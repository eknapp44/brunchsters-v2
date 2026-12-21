-- Spec 0016 / ADR 0019: the addresses allowed to sign in while the beta is private.
CREATE TABLE "BetaAccess" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BetaAccess_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BetaAccess_email_key" ON "BetaAccess"("email");

-- Prisma cannot express this (ADR 0008): only canonical addresses, so a lookup cannot miss.
ALTER TABLE "BetaAccess"
  ADD CONSTRAINT "BetaAccess_email_normalized" CHECK ("email" = lower(btrim("email")));
