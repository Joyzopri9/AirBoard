import { CONFIG, HAND_COLORS, LANDMARK } from "./config.js";

/**
 * Keeps up to 2 hand identities stable across frames using handedness
 * plus nearest wrist position (in mirrored normalized coordinates).
 */
export class HandIdentityTracker {
  constructor(options = {}) {
    this.mismatchPenalty = options.mismatchPenalty ?? CONFIG.identity.mismatchPenalty;
    this.maxMatchCost = options.maxMatchCost ?? CONFIG.identity.maxMatchCost;
    this.slotTimeoutMs = options.slotTimeoutMs ?? CONFIG.identity.slotTimeoutMs;
    this.slots = HAND_COLORS.map((meta) => ({
      id: meta.id,
      preferredLabel: meta.preferredLabel,
      color: meta.color,
      label: meta.label,
      short: meta.short,
      handedness: null,
      wrist: null,
      lastSeenMs: -Infinity,
      active: false,
    }));
  }

  reset() {
    for (const slot of this.slots) {
      slot.handedness = null;
      slot.wrist = null;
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

    // Mark stale slots unusable for continuity matching
    for (const slot of this.slots) {
      if (nowMs - slot.lastSeenMs > this.slotTimeoutMs) {
        slot.wrist = null;
        slot.handedness = null;
      }
      slot.active = false;
    }

    const assignedSlotByDet = new Array(detections.length).fill(-1);
    const usedSlots = new Set();

    // Find optimal 1-to-1 matching against slots that have recent position history
    const knownSlotIds = this.slots
      .filter((s) => s.wrist !== null)
      .map((s) => s.id);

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
      // Greedy best match (small N <= 2)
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

    // Assign any unmatched detections to free slots (prefer matching default handedness)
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
      if (!slot.handedness || distinctTwoLabels) {
        slot.handedness = det.handedness ?? slot.handedness;
      }
      slot.wrist = det.wrist;
      slot.lastSeenMs = nowMs;
      slot.active = true;

      tracked.push({
        handId: slot.id,
        color: slot.color,
        label: slot.label,
        short: slot.short,
        handedness: det.handedness,
        landmarks: det.landmarks,
      });
    }

    tracked.sort((a, b) => a.handId - b.handId);
    return tracked;
  }

  _matchCost(det, slot) {
    const dx = det.wrist.x - slot.wrist.x;
    const dy = det.wrist.y - slot.wrist.y;
    const dist = Math.hypot(dx, dy);
    const labelMismatch =
      det.handedness && slot.handedness && det.handedness !== slot.handedness
        ? this.mismatchPenalty
        : 0;
    return dist + labelMismatch;
  }
}
