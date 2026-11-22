PRAGMA foreign_keys = ON;

BEGIN TRANSACTION;

-- -----------------------------------------------------
-- 1. Application identities
-- -----------------------------------------------------

CREATE TABLE IF NOT EXISTS app_users (

    user_id TEXT PRIMARY KEY,

    -- Stable identity provided by Amazon Cognito.
    cognito_sub TEXT NOT NULL UNIQUE,

    email TEXT NOT NULL COLLATE NOCASE UNIQUE,

    full_name TEXT NOT NULL
        CHECK (length(trim(full_name)) > 0),

    app_role TEXT NOT NULL
        CHECK (
            app_role IN (
                'DRIVER',
                'COORDINATOR',
                'ADMIN'
            )
        ),

    -- Only DRIVER users must be linked to a driver record.
    driver_id TEXT UNIQUE,

    user_status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (
            user_status IN (
                'ACTIVE',
                'INACTIVE',
                'SUSPENDED'
            )
        ),

    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,

    CHECK (
        (
            app_role = 'DRIVER'
            AND driver_id IS NOT NULL
        )
        OR
        (
            app_role IN ('COORDINATOR', 'ADMIN')
            AND driver_id IS NULL
        )
    ),

    FOREIGN KEY (driver_id)
        REFERENCES drivers(driver_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);


-- -----------------------------------------------------
-- 2. Facility-level permissions
-- -----------------------------------------------------

CREATE TABLE IF NOT EXISTS user_facility_access (

    user_id TEXT NOT NULL,

    facility_id TEXT NOT NULL,

    can_view INTEGER NOT NULL DEFAULT 1
        CHECK (can_view IN (0, 1)),

    can_manage INTEGER NOT NULL DEFAULT 0
        CHECK (can_manage IN (0, 1)),

    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,

    PRIMARY KEY (user_id, facility_id),

    -- Managing a facility necessarily includes viewing it.
    CHECK (can_manage = 0 OR can_view = 1),

    FOREIGN KEY (user_id)
        REFERENCES app_users(user_id)
        ON DELETE CASCADE,

    FOREIGN KEY (facility_id)
        REFERENCES facilities(facility_id)
        ON DELETE RESTRICT
);


-- -----------------------------------------------------
-- 3. Authorization lookup indexes
-- -----------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_app_users_role_status
ON app_users(app_role, user_status);

CREATE INDEX IF NOT EXISTS idx_user_facility_access_facility
ON user_facility_access(facility_id);


COMMIT;