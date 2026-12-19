CREATE TABLE IF NOT EXISTS schema_migrations (
    version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_org_id ON inventory(tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS customers_org_id ON customers(tenant_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS vendors_org_id ON vendors(tenant_id, id);
CREATE TABLE IF NOT EXISTS operations_orders (
    id uuid PRIMARY KEY, tenant_id varchar(50) NOT NULL, product_id varchar(50) NOT NULL,
    vendor_id varchar(50), customer_id varchar(50),
    units integer NOT NULL CHECK(units BETWEEN 1 AND 100000000),
    unit_price numeric(15,2) NOT NULL CHECK(unit_price >= 0),
    previous_qty integer NOT NULL CHECK(previous_qty >= 0),
    next_qty integer NOT NULL CHECK(next_qty >= 0),
    created_by varchar(50) NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    receipt uuid UNIQUE, completed_by varchar(50) REFERENCES users(id), completed_at timestamptz,
    FOREIGN KEY(tenant_id, product_id) REFERENCES inventory(tenant_id,id),
    FOREIGN KEY(tenant_id, customer_id) REFERENCES customers(tenant_id,id),
    FOREIGN KEY(tenant_id, vendor_id) REFERENCES vendors(tenant_id,id),
    CHECK ((completed_by IS NULL) = (completed_at IS NULL)),
    CHECK (
        (customer_id IS NOT NULL AND vendor_id IS NULL AND receipt IS NULL
         AND completed_by IS NOT NULL AND previous_qty - units = next_qty)
        OR (vendor_id IS NOT NULL AND customer_id IS NULL AND (
          (receipt IS NULL AND completed_by IS NULL AND previous_qty = next_qty)
          OR (receipt IS NOT NULL AND completed_by IS NOT NULL AND previous_qty + units = next_qty)
        ))
    )
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_purchase ON operations_orders(tenant_id,product_id)
    WHERE completed_at IS NULL;
INSERT INTO schema_migrations(version) VALUES (1) ON CONFLICT DO NOTHING;
