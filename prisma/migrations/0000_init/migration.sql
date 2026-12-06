-- CreateTable
CREATE TABLE "BrigadeSchedule" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "brigadeNumber" TEXT NOT NULL,
    "startTime" TEXT DEFAULT '',
    "endTime" TEXT DEFAULT '',
    "startLocation" TEXT DEFAULT '',
    "endLocation" TEXT DEFAULT '',
    "driverChanges" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstStopDeparture" TEXT,
    "lastStopArrival" TEXT,
    "carrier" TEXT,
    "brigadeType" TEXT DEFAULT 'NORMALNA',
    "endLocation2" TEXT DEFAULT '',
    "endTime2" TEXT DEFAULT '',
    "firstStopDeparture2" TEXT DEFAULT '',
    "lastStopArrival2" TEXT DEFAULT '',
    "startLocation2" TEXT DEFAULT '',
    "startTime2" TEXT DEFAULT '',

    CONSTRAINT "BrigadeSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactMessage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NOWA',
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "direction" TEXT NOT NULL DEFAULT 'TO_DRIVER',
    "repliedAt" TIMESTAMP(3),
    "reply" TEXT,
    "replyBy" TEXT,

    CONSTRAINT "DriverNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriverRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "reason" TEXT,
    "dateStart" TIMESTAMP(3),
    "dateEnd" TIMESTAMP(3),
    "dutyId" TEXT,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responseNotes" TEXT,

    CONSTRAINT "DriverRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Duty" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "brigade" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "vehicleId" TEXT,
    "notes" TEXT,
    "replacementVehicleId" TEXT,
    "shift" TEXT,
    "isExtra" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Duty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Line" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "startStop" TEXT DEFAULT '',
    "endStop" TEXT DEFAULT '',
    "description" TEXT,
    "directions" TEXT,
    "brigades" TEXT,
    "carrier" TEXT,

    CONSTRAINT "Line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "dutyId" TEXT NOT NULL,
    "startMileage" INTEGER NOT NULL,
    "endMileage" INTEGER NOT NULL,
    "startScreenshot" TEXT NOT NULL,
    "endScreenshot" TEXT NOT NULL,
    "summaryFile" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "depotScreenshots" TEXT,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'KIEROWCA',
    "carrier" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "age" INTEGER,
    "assignedVehicleId" TEXT,
    "avatar" TEXT,
    "badgeNumber" TEXT,
    "bio" TEXT,
    "workingDays" TEXT,
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "discordId" TEXT,
    "discordNotify" BOOLEAN NOT NULL DEFAULT true,
    "discordUsername" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "carrier" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "registration" TEXT NOT NULL,
    "fleetNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SPRAWNY',
    "imageUrl" TEXT,
    "year" INTEGER,
    "capacity" TEXT,
    "mileage" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleDefect" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "defectType" TEXT,
    "workshopStart" TIMESTAMP(3),
    "workshopEnd" TIMESTAMP(3),
    "adminNotes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NOWE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "photos" TEXT,

    CONSTRAINT "VehicleDefect_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Report_dutyId_key" ON "Report"("dutyId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_discordId_key" ON "User"("discordId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_registration_key" ON "Vehicle"("registration" ASC);

-- AddForeignKey
ALTER TABLE "BrigadeSchedule" ADD CONSTRAINT "BrigadeSchedule_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "Line"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverNotification" ADD CONSTRAINT "DriverNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriverRequest" ADD CONSTRAINT "DriverRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Duty" ADD CONSTRAINT "Duty_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "Line"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Duty" ADD CONSTRAINT "Duty_replacementVehicleId_fkey" FOREIGN KEY ("replacementVehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Duty" ADD CONSTRAINT "Duty_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Duty" ADD CONSTRAINT "Duty_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_dutyId_fkey" FOREIGN KEY ("dutyId") REFERENCES "Duty"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_assignedVehicleId_fkey" FOREIGN KEY ("assignedVehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleDefect" ADD CONSTRAINT "VehicleDefect_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleDefect" ADD CONSTRAINT "VehicleDefect_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
