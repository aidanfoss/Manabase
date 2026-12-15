// frontend/src/components/chat/TradeLogCard.jsx
import React from "react";
import { ArrowsRightLeftIcon } from "@heroicons/react/24/solid";
import {
  TRADE_LOG_LABELS,
  describeTradeLog,
  formatTradeValue,
  splitTradeItems,
} from "../../utils/tradeLog";

const MAX_ITEMS_SHOWN = 4;

function ItemList({ title, items, value }) {
  const shown = items.slice(0, MAX_ITEMS_SHOWN);
  const hidden = items.length - shown.length;
  return (
    <div className="trade-log-side">
      <div className="trade-log-side-head">
        <span>{title}</span>
        <span>{formatTradeValue(value)}</span>
      </div>
      {items.length === 0 ? (
        <span className="iou-muted">Nothing</span>
      ) : (
        <ul>
          {shown.map((item, idx) => (
            <li key={`${item.card_name}-${idx}`}>
              {item.quantity > 1 && <span className="trade-log-qty">{item.quantity}x</span>}
              <span className="trade-log-name">{item.card_name}</span>
              {item.is_foil && <span className="trade-log-foil">Foil</span>}
            </li>
          ))}
          {hidden > 0 && <li className="iou-muted">+{hidden} more</li>}
        </ul>
      )}
    </div>
  );
}

// A trade event (proposal, counter, accept, decline, completion) shown inside a DM thread.
export default function TradeLogCard({ log, isMe, currentUserId, partnerName, onViewTrade }) {
  const { give, get, giveValue, getValue } = splitTradeItems(log, currentUserId);

  return (
    <div className="iou-card trade-log-card" data-testid="trade-log-card">
      <div className="iou-card-header">
        <span className="iou-card-title">
          <ArrowsRightLeftIcon aria-hidden="true" /> Trade
        </span>
        <span className={`iou-status trade-${log.action}`}>{TRADE_LOG_LABELS[log.action] || log.action}</span>
      </div>

      <p className="trade-log-summary">{describeTradeLog(log, { isMe, partnerName })}</p>

      {(give.length > 0 || get.length > 0) && (
        <div className="trade-log-sides">
          <ItemList title="You give" items={give} value={giveValue} />
          <ItemList title="You get" items={get} value={getValue} />
        </div>
      )}

      {onViewTrade && (
        <div className="iou-actions">
          <button type="button" className="iou-btn" onClick={onViewTrade}>
            View trade
          </button>
        </div>
      )}
    </div>
  );
}
