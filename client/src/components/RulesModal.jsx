import React from 'react';

export default function RulesModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Ludo Royale Rules</h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>
        <ul className="rules-list">
          <li>
            <strong>Deploy on 6:</strong> Roll a <code>6</code> to move a pawn from your corner yard onto your colored start square.
          </li>
          <li>
            <strong>Bonus Rolls:</strong> Rolling a <code>6</code>, capturing an opponent pawn, or reaching the center HOME triangle grants an extra roll.
          </li>
          <li>
            <strong>Triple-6 Penalty:</strong> Rolling three <code>6</code>s in a row forfeits your turn.
          </li>
          <li>
            <strong>Safe Squares:</strong> Colored start squares and star squares protect all pawns from capture.
          </li>
          <li>
            <strong>Kill to Unlock Home (Optional):</strong> When enabled by the host, you must capture at least one opponent pawn to unlock your home lane. Until then, your pawns keep circling the outer track normally.
          </li>
          <li>
            <strong>Fast Start &amp; Pair Shield (Optional):</strong> Fast Start deploys 1 pawn on Turn 1. Pair Shield protects 2+ same-color pawns stacked on the same square.
          </li>
          <li>
            <strong>Win Condition:</strong> Exact roll required to enter the center HOME triangle. First player to get all 4 pawns home wins.
          </li>
        </ul>
      </div>
    </div>
  );
}
