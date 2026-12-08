import React, { useEffect, useRef, useState } from 'react';
import { COLOR_THEMES } from '../lib/ludoBoard';

const QUICK_REACTIONS = ['Nice!', 'Good luck!', 'Oops!', 'Close!', 'Well played!', 'GG!'];

export default function ChatBox({ messages, onSend }) {
  const [text, setText] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  function handleSubmit(e) {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    onSend(clean);
    setText('');
  }

  return (
    <div className="chat-box">
      <div className="chat-header">Table Chat</div>
      <div className="quick-reactions">
        {QUICK_REACTIONS.map((rx) => (
          <button
            key={rx}
            type="button"
            className="rx-btn"
            onClick={() => onSend(rx)}
          >
            {rx}
          </button>
        ))}
      </div>
      <div className="chat-messages" ref={listRef}>
        {messages.length === 0 ? (
          <div className="chat-empty">Say hi or tap a quick message!</div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="chat-msg">
              <span
                className="chat-author"
                style={{ color: COLOR_THEMES[m.color]?.hex || '#38bdf8' }}
              >
                {m.name}:
              </span>{' '}
              <span>{m.message}</span>
            </div>
          ))
        )}
      </div>
      <form className="chat-form" onSubmit={handleSubmit}>
        <input
          type="text"
          maxLength={160}
          placeholder="Message table..."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn btn-sm btn-gold">
          Send
        </button>
      </form>
    </div>
  );
}
