// frontend/src/components/chat/IouCard.jsx
import React from "react";
import { BanknotesIcon } from "@heroicons/react/24/solid";
import { useChat } from "../../context/ChatContext";
import { formatIouAmount } from "../../utils/iou";
import IouActions from "./IouActions";

const STATUS_LABELS = {
  pending: "Pending",
  confirmed: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
  settled: "Settled",
};

export default function IouCard({ iou, isCreator, currentUserId, partnerName }) {
  const { applyMessageUpdate } = useChat();
  const owedToMe = iou.creditor_id === currentUserId;

  return (
    <div className="iou-card" data-testid="iou-card">
      <div className="iou-card-header">
        <span className="iou-card-title">
          <BanknotesIcon aria-hidden="true" /> IOU
        </span>
        <span className={`iou-status ${iou.status}`}>{STATUS_LABELS[iou.status] || iou.status}</span>
      </div>

      <div className="iou-card-body">
        {iou.card_image_url && <img src={iou.card_image_url} alt="" loading="lazy" />}
        <div className="iou-card-details">
          <span className="iou-card-amount">{formatIouAmount(iou.amount)}</span>
          <span>{owedToMe ? `${partnerName} owes you` : `You owe ${partnerName}`}</span>
          {iou.card_name && (
            <span className="iou-muted">
              For {iou.card_name}
              {iou.card_set ? ` (${iou.card_set.toUpperCase()})` : ""}
            </span>
          )}
          {iou.notes && <span className="iou-muted">{iou.notes}</span>}
        </div>
      </div>

      {iou.status === "pending" && isCreator && (
        <p className="iou-muted">Waiting for {partnerName} to confirm.</p>
      )}

      <IouActions
        iouId={iou.iou_id}
        status={iou.status}
        isCreator={isCreator}
        owedToMe={owedToMe}
        onUpdated={(res) => res?.message && applyMessageUpdate(res.message)}
      />
    </div>
  );
}
