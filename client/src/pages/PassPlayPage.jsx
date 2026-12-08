import React, { useEffect, useMemo, useRef, useState } from 'react';
import { COLOR_THEMES, getTokenBoardPosition } from '../lib/ludoBoard';
import { sfx } from '../lib/sound';
import {
  applyLocalMove,
  createLocalMatch,
  pickSmartLocalMove,
  rollLocalDice,
} from '../lib/localEngine';
import LudoBoard from '../components/LudoBoard';
import PlayerCard from '../components/PlayerCard';

export default function PassPlayPage({ config, onExit }) {
  const [match, setMatch] = useState(() => createLocalMatch(config.seats, config.options));
  const [rolling, setRolling] = useState(false);
  const [rollingPlayerId, setRollingPlayerId] = useState(null);
  const [diceOwnerHoldId, setDiceOwnerHoldId] = useState(null);
  const [overrideTokens, setOverrideTokens] = useState(null);
  const [hoppingKey, setHoppingKey] = useState(null);
  const [fxBurst, setFxBurst] = useState(null);

  const animTimersRef = useRef([]);
  const rollHoldTimerRef = useRef(null);
  const autoMoveLockRef = useRef(null);

  function clearAnimTimers() {
    for (const t of animTimersRef.current) clearTimeout(t);
    animTimersRef.current = [];
  }

  function clearRollHoldTimer() {
    if (rollHoldTimerRef.current) {
      clearTimeout(rollHoldTimerRef.current);
      rollHoldTimerRef.current = null;
    }
  }

  useEffect(
    () => () => {
      clearAnimTimers();
      clearRollHoldTimer();
    },
    []
  );

  const activeTurnPlayerId = match.gameState.currentTurnPlayerId;
  const displayDiceOwnerId = diceOwnerHoldId || activeTurnPlayerId;
  const activePlayer = match.players.find((p) => p.playerId === activeTurnPlayerId);
  const canHumanRoll =
    match.status === 'playing' &&
    match.gameState.phase === 'roll' &&
    !diceOwnerHoldId &&
    activePlayer &&
    !activePlayer.isBot;

  function triggerRoll() {
    if (
      match.status !== 'playing' ||
      match.gameState.phase !== 'roll' ||
      rolling ||
      diceOwnerHoldId
    ) {
      return;
    }
    clearRollHoldTimer();
    sfx.roll();
    const { state: nextState, rollerId, forfeited, turnChanged } = rollLocalDice(match);
    setRollingPlayerId(rollerId);
    setDiceOwnerHoldId(rollerId);
    setRolling(true);
    setMatch(nextState);

    const t = setTimeout(() => {
      setRolling(false);
      if (forfeited) sfx.forfeit();
      if (turnChanged) {
        rollHoldTimerRef.current = setTimeout(() => {
          setDiceOwnerHoldId(null);
          setRollingPlayerId(null);
        }, 420);
      } else {
        setDiceOwnerHoldId(null);
        setRollingPlayerId(null);
      }
    }, 300);
    animTimersRef.current.push(t);
  }

  function triggerMove(tokenIndex) {
    if (match.status !== 'playing' || match.gameState.phase !== 'move') return;
    clearAnimTimers();
    clearRollHoldTimer();
    setDiceOwnerHoldId(null);
    setRollingPlayerId(null);

    const { state: nextState, moveResult } = applyLocalMove(match, tokenIndex);
    setMatch(nextState);

    const { playerId, fromStep, toStep, path, captured, reachedHome, gameFinished } =
      moveResult;
    const mover = nextState.players.find((p) => p.playerId === playerId);
    const hopPath =
      Array.isArray(path) && path.length > 0
        ? path
        : fromStep >= 0 && toStep > fromStep
        ? Array.from({ length: toStep - fromStep }, (_, i) => fromStep + i + 1)
        : [];

    if (!mover || fromStep === -1 || hopPath.length === 0) {
      if (fromStep === -1) {
        sfx.deploy();
        setHoppingKey(`${playerId}-${tokenIndex}`);
        const t = setTimeout(() => setHoppingKey(null), 240);
        animTimersRef.current.push(t);
      } else {
        sfx.step();
      }
      return;
    }

    const baseTokensMap = {};
    for (const p of nextState.players) baseTokensMap[p.playerId] = [...p.tokens];
    baseTokensMap[playerId][tokenIndex] = fromStep;

    if (captured?.length > 0) {
      for (const cap of captured) {
        const capPlayer = nextState.players.find((p) => p.playerId === cap.playerId);
        if (capPlayer) {
          const offsets = { red: 0, green: 13, yellow: 26, blue: 39 };
          const landingGlobal = (offsets[mover.color] + toStep) % 52;
          const oppStep = (landingGlobal - offsets[capPlayer.color] + 52) % 52;
          baseTokensMap[cap.playerId][cap.tokenIndex] = oppStep;
        }
      }
    }

    setOverrideTokens(baseTokensMap);

    hopPath.forEach((curStep, idx) => {
      const timer = setTimeout(() => {
        setOverrideTokens((prev) =>
          prev
            ? {
                ...prev,
                [playerId]: prev[playerId].map((val, tIdx) =>
                  tIdx === tokenIndex ? curStep : val
                ),
              }
            : null
        );
        setHoppingKey(`${playerId}-${tokenIndex}`);
        sfx.hop(idx);

        if (idx === hopPath.length - 1) {
          const doneTimer = setTimeout(() => {
            setOverrideTokens(null);
            setHoppingKey(null);
            if (gameFinished) sfx.win();
            else if (captured?.length > 0) {
              sfx.capture();
              const pos = getTokenBoardPosition(mover.color, tokenIndex, toStep);
              setFxBurst({
                key: Date.now(),
                type: 'capture',
                leftPct: ((pos.col + 0.5) / 15) * 100,
                topPct: ((pos.row + 0.5) / 15) * 100,
              });
            } else if (reachedHome) {
              sfx.home();
              const pos = getTokenBoardPosition(mover.color, tokenIndex, toStep);
              setFxBurst({
                key: Date.now(),
                type: 'home',
                leftPct: ((pos.col + 0.5) / 15) * 100,
                topPct: ((pos.row + 0.5) / 15) * 100,
              });
            }
          }, 130);
          animTimersRef.current.push(doneTimer);
        }
      }, (idx + 1) * 125);
      animTimersRef.current.push(timer);
    });
  }

  // Bot automation
  useEffect(() => {
    if (
      match.status !== 'playing' ||
      !activePlayer?.isBot ||
      rolling ||
      diceOwnerHoldId
    ) {
      return undefined;
    }
    const delay = match.gameState.phase === 'roll' ? 650 : 520;
    const t = setTimeout(() => {
      if (match.gameState.phase === 'roll') triggerRoll();
      else if (match.gameState.phase === 'move') {
        const idx = pickSmartLocalMove(match);
        if (idx !== null) triggerMove(idx);
      }
    }, delay);
    return () => clearTimeout(t);
  }, [match, activePlayer?.isBot, rolling, diceOwnerHoldId]);

  // Single-legal-move convenience for human players
  useEffect(() => {
    if (
      match.status !== 'playing' ||
      !activePlayer ||
      activePlayer.isBot ||
      match.gameState.phase !== 'move' ||
      match.legalMoves.length !== 1 ||
      rolling ||
      diceOwnerHoldId
    ) {
      autoMoveLockRef.current = null;
      return undefined;
    }
    const key = `${activePlayer.playerId}-${match.gameState.diceValue}-${match.legalMoves[0]}`;
    if (autoMoveLockRef.current === key) return undefined;
    autoMoveLockRef.current = key;
    const t = setTimeout(() => triggerMove(match.legalMoves[0]), 380);
    return () => clearTimeout(t);
  }, [match, activePlayer, rolling, diceOwnerHoldId]);

  // Spacebar shortcut
  useEffect(() => {
    function onKeyDown(e) {
      if (e.code !== 'Space') return;
      if (canHumanRoll && !rolling) {
        e.preventDefault();
        triggerRoll();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canHumanRoll, rolling]);

  const displayPlayers = useMemo(() => {
    if (!overrideTokens) return match.players;
    return match.players.map((p) => ({
      ...p,
      tokens: overrideTokens[p.playerId] || p.tokens,
    }));
  }, [match.players, overrideTokens]);

  const playerByColor = (color) =>
    match.players.find((p) => p.color === color) || null;

  const activeRulesList = [];
  if (match.requireCaptureToHome) activeRulesList.push('Kill to Unlock Home');
  if (match.fastStart) activeRulesList.push('Fast Start');
  if (match.safePairs) activeRulesList.push('Pair Shield');

  const renderCornerPod = (color, align) => {
    const p = playerByColor(color);
    return (
      <PlayerCard
        player={p}
        align={align}
        isCurrentTurn={p ? activeTurnPlayerId === p.playerId : false}
        isDiceOwner={p ? displayDiceOwnerId === p.playerId : false}
        isMe={false}
        turnDeadline={null}
        turnSeconds={0}
        requireCaptureToHome={Boolean(match.requireCaptureToHome)}
        diceValue={match.gameState.diceValue}
        rolling={Boolean(p && rolling && rollingPlayerId === p.playerId)}
        canRoll={p ? canHumanRoll && p.playerId === activePlayer?.playerId : false}
        onRoll={triggerRoll}
      />
    );
  };

  return (
    <main className="room-layout">
      <div className="room-topbar card royal-card">
        <div className="room-title-row">
          <h2>Pass &amp; Play</h2>
          <span className="vis-badge public">Local Device ({match.players.length} Players)</span>
          {activeRulesList.map((rule) => (
            <span key={rule} className="pill pill-gold">
              {rule}
            </span>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-danger-ghost btn-sm"
          onClick={() => {
            sfx.uiClick();
            onExit();
          }}
        >
          Exit Match
        </button>
      </div>

      <div className="game-arena">
        <div className="board-stage">
          <div className="corner-row">
            {renderCornerPod('red', 'left')}
            {renderCornerPod('green', 'right')}
          </div>

          <div className="board-wrapper">
            <LudoBoard
              players={displayPlayers}
              currentTurnPlayerId={activeTurnPlayerId}
              myPlayerId={activePlayer && !activePlayer.isBot ? activePlayer.playerId : null}
              phase={match.gameState.phase}
              legalMoves={match.legalMoves}
              hoppingKey={hoppingKey}
              fxBurst={fxBurst}
              onMoveToken={triggerMove}
            />

            {match.status === 'finished' && (
              <div className="podium-overlay">
                <div className="podium-card card royal-card">
                  <div className="badge badge-gold">Match Complete</div>
                  <h2>
                    {match.players.find((p) => p.finishedRank === 1)?.name || 'Winner'} Wins!
                  </h2>
                  <div className="podium-list">
                    {[...match.players]
                      .sort((a, b) => (a.finishedRank || 9) - (b.finishedRank || 9))
                      .map((p) => (
                        <div key={p.playerId} className="podium-row">
                          <span className="podium-rank">
                            {p.finishedRank === 1 ? '1st' : p.finishedRank === 2 ? '2nd' : p.finishedRank === 3 ? '3rd' : `#${p.finishedRank}`}
                          </span>
                          <span className="seat-swatch" style={{ background: COLOR_THEMES[p.color].hex }} />
                          <strong>{p.name}</strong>
                        </div>
                      ))}
                  </div>
                  <div className="podium-actions">
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={() => {
                        sfx.uiClick();
                        setMatch(createLocalMatch(config.seats, config.options));
                      }}
                    >
                      Play Again
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={onExit}>
                      Back to Home
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="corner-row">
            {renderCornerPod('blue', 'left')}
            {renderCornerPod('yellow', 'right')}
          </div>
        </div>

        <aside className="side-rail">
          <div className={`card royal-card panel turn-spotlight ${canHumanRoll ? 'is-mine' : ''}`}>
            <div className="spotlight-label">
              {activePlayer
                ? match.gameState.phase === 'roll'
                  ? `${activePlayer.name}'s Turn — Tap Dice Beside Name!`
                  : `${activePlayer.name} — Tap a Glowing Pawn!`
                : 'Match Complete'}
            </div>

            <div className="action-feed">
              <span
                className="banner-dot"
                style={{ background: COLOR_THEMES[activePlayer?.color]?.hex || '#facc15' }}
              />
              <span>{match.gameState.lastAction}</span>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
