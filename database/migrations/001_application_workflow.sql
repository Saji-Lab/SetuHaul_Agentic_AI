
PRAGMA foreign_keys = ON;

BEGIN TRANSACTION;

-- 1. Stores human approval requests
CREATE TABLE IF NOT EXISTS approval_requests (
    approval_request_id TEXT PRIMARY KEY,

    shipment_id TEXT NOT NULL,
    requested_action TEXT NOT NULL
        CHECK (
            requested_action IN (
                'CREATE_APPOINTMENT',
                'RESCHEDULE_APPOINTMENT',
                'CANCEL_APPOINTMENT'
            )
        ),

    proposed_slot_id TEXT,

    request_reason TEXT NOT NULL,
    risk_level TEXT NOT NULL
        CHECK (
            risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
        ),

    approval_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (
            approval_status IN (
                'PENDING',
                'APPROVED',
                'REJECTED',
                'EXPIRED',
                'CANCELLED'
            )
        ),

    request_context_json TEXT NOT NULL,

    requested_by TEXT NOT NULL,
    reviewed_by TEXT,
    requested_at TEXT NOT NULL,
    reviewed_at TEXT,
    expires_at TEXT,
    review_comments TEXT,

    FOREIGN KEY (shipment_id)
        REFERENCES shipments(shipment_id),

    FOREIGN KEY (proposed_slot_id)
        REFERENCES appointment_slots(slot_id)
);


-- 2. Stores an audit trail of business actions
CREATE TABLE IF NOT EXISTS audit_events (
    audit_event_id TEXT PRIMARY KEY,

    shipment_id TEXT NOT NULL,
    approval_request_id TEXT,

    event_type TEXT NOT NULL,
    performed_by TEXT NOT NULL,
    actor_role TEXT,

    previous_value_json TEXT,
    new_value_json TEXT,
    event_details_json TEXT,

    correlation_id TEXT,
    event_timestamp TEXT NOT NULL,

    FOREIGN KEY (shipment_id)
        REFERENCES shipments(shipment_id),

    FOREIGN KEY (approval_request_id)
        REFERENCES approval_requests(approval_request_id)
);


-- Indexes for dashboard and workflow queries
CREATE INDEX IF NOT EXISTS idx_approval_status
ON approval_requests(approval_status);

CREATE INDEX IF NOT EXISTS idx_approval_shipment
ON approval_requests(shipment_id);

CREATE INDEX IF NOT EXISTS idx_audit_shipment
ON audit_events(shipment_id);

CREATE INDEX IF NOT EXISTS idx_audit_timestamp
ON audit_events(event_timestamp);

COMMIT;
