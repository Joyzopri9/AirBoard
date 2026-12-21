import { CONFIG, HAND_COLORS, LANDMARK } from "./config.js";

/**
 * Keeps up to 2 hand identities stable across frames primarily by
 * wrist position + predicted velocity, using handedness only as a tie-breaker.
 */
export class HandIdentityTracker {
  constructor(options = {}) {
    this.tieBreakerPenalty = options.tieBreakerPenalty ?? CONFIG.identity.tieBreakerPenalty;
    this.maxMatchCost = options.maxMatchCost ?? CONFIG.identity.maxMatchCost;
    this.slotTimeoutMs = options.slotTimeoutMs ?? CONFIG.identity.slotTimeoutMs;
    this.maxPredictionSec = options.maxPredictionSec ?? CONFIG.identity.maxPredictionSec;
    this.velocitySmoothing = options.velocitySmoothing ?? CONFIG.identity.velocitySmoothing;

    this.slots = HAND_COLORS.map((meta) => ({
      id: meta.id,
      preferredLabel: meta.preferredLabel,
      color: meta.color,
      label: meta.label,
      short: meta.short,
      handedness: null,
      wrist: null,
      vel: { x: 0, y: 0 },
      hasVel: false,
      predicted: null,
      lastSeenMs: -Infinity,
      active: false,
    }));
  }

  reset() {
    for (const slot of this.slots) {
      slot.handedness = null;
      slot.wrist = null;
      slot.vel = { x: 0, y: 0 };
      slot.hasVel = false;
      slot.predicted = null;
      slot.lastSeenMs = -Infinity;
      slot.active = false;
    }
  }

  assign(rawDetections, nowMs) {
    const detections = rawDetections.slice(0, 2).map((det) => {
      const w = det.landmarks[LANDMARK.WRIST];
      return {
        landmarks: det.landmarks,
        handedness: det.handedness ?? null,
        wrist: { x: 1 - w.x, y: w.y },
      };
    });

    // Update predicted wrist positions; clear expired slots
    for (const slot of this.slots) {
      const gapMs = nowMs - slot.lastSeenMs;
      if (slot.wrist && gapMs > this.slotTimeoutMs) {
        slot.wrist = null;
        slot.handedness = null;
        slot.vel = { x: 0, y: 0 };
        slot.hasVel = false;
        slot.predicted = null;
      } else if (slot.wrist) {
        const dtSec = Math.min(Math.max(gapMs / 1000, 0), this.maxPredictionSec);
        slot.predicted = {
          x: slot.wrist.x + slot.vel.x * dtSec,
          y: slot.wrist.y + slot.vel.y * dtSec,
        };
      }
      slot.active = false;
    }

    const assignedSlotByDet = new Array(detections.length).fill(-1);
    const usedSlots = new Set();
    const knownSlotIds = this.slots.filter((s) => s.predicted !== null).map((s) => s.id);

    if (detections.length === 2 && knownSlotIds.length === 2) {
      const cost00 = this._matchCost(detections[0], this.slots[0]);
      const cost11 = this._matchCost(detections[1], this.slots[1]);
      const cost01 = this._matchCost(detections[0], this.slots[1]);
      const cost10 = this._matchCost(detections[1], this.slots[0]);

      if (cost00 + cost11 <= cost01 + cost10) {
        if (cost00 <= this.maxMatchCost) {
          assignedSlotByDet[0] = 0;
          usedSlots.add(0);
        }
        if (cost11 <= this.maxMatchCost) {
          assignedSlotByDet[1] = 1;
          usedSlots.add(1);
        }
      } else {
        if (cost01 <= this.maxMatchCost) {
          assignedSlotByDet[0] = 1;
          usedSlots.add(1);
        }
        if (cost10 <= this.maxMatchCost) {
          assignedSlotByDet[1] = 0;
          usedSlots.add(0);
        }
      }
    } else if (detections.length > 0 && knownSlotIds.length > 0) {
      const pairs = [];
      for (let d = 0; d < detections.length; d++) {
        for (const sId of knownSlotIds) {
          const cost = this._matchCost(detections[d], this.slots[sId]);
          if (cost <= this.maxMatchCost) {
            pairs.push({ d, sId, cost });
          }
        }
      }
      pairs.sort((a, b) => a.cost - b.cost);
      for (const p of pairs) {
        if (assignedSlotByDet[p.d] === -1 && !usedSlots.has(p.sId)) {
          assignedSlotByDet[p.d] = p.sId;
          usedSlots.add(p.sId);
        }
      }
    }

    // Assign any unmatched detections to free slots (handedness tie-breaker)
    for (let d = 0; d < detections.length; d++) {
      if (assignedSlotByDet[d] !== -1) continue;
      const freeSlots = this.slots.filter((s) => !usedSlots.has(s.id));
      const detLabel = detections[d].handedness;
      const preferred =
        freeSlots.find((s) => detLabel && s.preferredLabel === detLabel) ??
        freeSlots[0];
      if (preferred) {
        assignedSlotByDet[d] = preferred.id;
        usedSlots.add(preferred.id);
      }
    }

    const distinctTwoLabels =
      detections.length === 2 &&
      Boolean(detections[0].handedness) &&
      Boolean(detections[1].handedness) &&
      detections[0].handedness !== detections[1].handedness;

    const tracked = [];
    for (let d = 0; d < detections.length; d++) {
      const slotId = assignedSlotByDet[d];
      if (slotId === -1) continue;
      const slot = this.slots[slotId];
      const det = detections[d];

      if (slot.wrist) {
        const dtSec = (nowMs - slot.lastSeenMs) / 1000;
        if (dtSec > 0.005 && dtSec <= 0.25) {
          const instVx = clamp((det.wrist.x - slot.wrist.x) / dtSec, -2.5, 2.5);
          const instVy = clamp((det.wrist.y - slot.wrist.y) / dtSec, -2.5, 2.5);
          if (!slot.hasVel) {
            slot.vel = { x: instVx, y: instVy };
            slot.hasVel = true;
          } else {
            const a = this.velocitySmoothing;
            slot.vel = {
              x: clamp(slot.vel.x * (1 - a) + instVx * a, -2.5, 2.5),
              y: clamp(slot.vel.y * (1 - a) + instVy * a, -2.5, 2.5),
            };
          }
        } else {
          slot.vel = { x: 0, y: 0 };
          slot.hasVel = false;
        }
      } else {
        slot.vel = { x: 0, y: 0 };
        slot.hasVel = false;
      }

      if (!slot.handedness || distinctTwoLabels) {
        slot.handedness = det.handedness ?? slot.handedness;
      }
      slot.wrist = det.wrist;
      slot.predicted = det.wrist;
      slot.lastSeenMs = nowMs;
      slot.active = true;

      tracked.push({
        handId: slot.id,
        color: slot.color,
        label: slot.label,
        short: slot.short,
        handedness: det.handedness,
        wrist: det.wrist,
        landmarks: det.landmarks,
      });
    }

    tracked.sort((a, b) => a.handId - b.handId);
    return tracked;
  }

  _matchCost(det, slot) {
    const dx = det.wrist.x - slot.predicted.x;
    const dy = det.wrist.y - slot.predicted.y;
    const dist = Math.hypot(dx, dy);
    const labelPenalty =
      det.handedness && slot.handedness && det.handedness !== slot.handedness
        ? this.tieBreakerPenalty
        : 0;
    return dist + labelPenalty;
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
