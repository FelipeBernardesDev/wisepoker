-- CreateTable
CREATE TABLE "hand_histories" (
    "id" SERIAL NOT NULL,
    "public_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "table_id" INTEGER NOT NULL,
    "hand_id" TEXT NOT NULL,
    "hand_number" INTEGER NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'PLAY',
    "rake_amount" INTEGER NOT NULL DEFAULT 0,
    "board" JSONB,
    "pots" JSONB,
    "winners" JSONB NOT NULL,
    "players" JSONB NOT NULL,
    "actions" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hand_histories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hand_histories_public_id_key" ON "hand_histories"("public_id");

-- CreateIndex
CREATE UNIQUE INDEX "hand_histories_hand_id_key" ON "hand_histories"("hand_id");

-- CreateIndex
CREATE INDEX "hand_histories_table_id_idx" ON "hand_histories"("table_id");

-- AddForeignKey
ALTER TABLE "hand_histories" ADD CONSTRAINT "hand_histories_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;
