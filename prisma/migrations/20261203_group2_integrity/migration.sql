-- DropForeignKey
ALTER TABLE "BrigadeSchedule" DROP CONSTRAINT "BrigadeSchedule_lineId_fkey";

-- DropForeignKey
ALTER TABLE "Duty" DROP CONSTRAINT "Duty_lineId_fkey";

-- CreateIndex
CREATE INDEX "BrigadeSchedule_lineId_idx" ON "BrigadeSchedule"("lineId");

-- CreateIndex
CREATE UNIQUE INDEX "BrigadeSchedule_lineId_brigadeNumber_key" ON "BrigadeSchedule"("lineId", "brigadeNumber");

-- CreateIndex
CREATE INDEX "DriverNotification_userId_direction_createdAt_idx" ON "DriverNotification"("userId", "direction", "createdAt");

-- CreateIndex
CREATE INDEX "DriverRequest_userId_status_idx" ON "DriverRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "DriverRequest_status_createdAt_idx" ON "DriverRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Duty_userId_date_idx" ON "Duty"("userId", "date");

-- CreateIndex
CREATE INDEX "Duty_vehicleId_date_idx" ON "Duty"("vehicleId", "date");

-- CreateIndex
CREATE INDEX "Duty_status_idx" ON "Duty"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Line_number_key" ON "Line"("number");

-- CreateIndex
CREATE INDEX "VehicleDefect_vehicleId_status_idx" ON "VehicleDefect"("vehicleId", "status");

-- CreateIndex
CREATE INDEX "VehicleDefect_status_createdAt_idx" ON "VehicleDefect"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "BrigadeSchedule" ADD CONSTRAINT "BrigadeSchedule_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "Line"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Duty" ADD CONSTRAINT "Duty_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "Line"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
