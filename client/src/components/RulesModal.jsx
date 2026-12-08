import React from 'react';

export default function RulesModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Ludo Arena Rules</h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <ul className="rules-list">
          <li>
            <strong>Deploy on 6:</strong> Roll a <code>6</code> to move a token from your corner yard onto your colored start square.
          </li>
          <li>
            <strong>Bonus Rolls:</strong> Rolling a <code>6</code>, capturing an opponent token, or reaching the center HOME triangle grants an extra roll.
          </li>
          <li>
            <strong>Triple-6 Penalty:</strong> Rolling three <code>6</code>s in a row forfeits your turn!
          </li>
          <li>
            <strong>Safe Squares:</strong> Colored start squares and ★ star squares protect all tokens from capture.
          </li>
          <li>
            <strong>Captures:</strong> Landing on an opponent token on an unmarked outer square sends it back to its yard.
          </li>
          <li>
            <strong>Win Condition:</strong> Exact roll required to enter the center HOME triangle. First player to get all 4 tokens home wins!
          </li>
        </ul>
      </div>
    </div>
  );
}
