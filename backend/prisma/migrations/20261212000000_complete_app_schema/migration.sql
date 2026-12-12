BEGIN;

-- AlterTable
ALTER TABLE "Movie" ADD COLUMN     "actors" TEXT,
ADD COLUMN     "director" TEXT;

-- AlterTable
ALTER TABLE "Series" ADD COLUMN     "actors" TEXT,
ADD COLUMN     "director" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "assignedIp" TEXT,
ADD COLUMN     "currentStreamSession" TEXT,
ADD COLUMN     "downloadsToday" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "isPremiumTrial" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastDownloadAt" TIMESTAMP(3),
ADD COLUMN     "trialExpiry" TIMESTAMP(3),
ADD COLUMN     "trialPassword" TEXT,
ADD COLUMN     "trialRequested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "trialUsername" TEXT,
ALTER COLUMN "passwordHash" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'INFO',
    "link" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserNotification" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StreamProfile" (
    "id" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "contentType" "ContentType" NOT NULL,
    "contentId" TEXT NOT NULL,
    "videoCodec" TEXT,
    "resolution" TEXT,
    "fps" DOUBLE PRECISION,
    "bitrate" INTEGER,
    "audioCodec" TEXT,
    "audioChannels" INTEGER,
    "audioLanguage" TEXT,
    "subtitleFormats" TEXT,
    "browserSupported" BOOLEAN NOT NULL DEFAULT true,
    "transcodingRequired" BOOLEAN NOT NULL DEFAULT false,
    "transcodeType" TEXT,
    "isBroken" BOOLEAN NOT NULL DEFAULT false,
    "lastCheckedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StreamProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrialProvider" (
    "id" TEXT NOT NULL,
    "providerName" TEXT NOT NULL,
    "providerType" "ProviderType" NOT NULL DEFAULT 'XTREAM',
    "serverUrl" TEXT,
    "username" TEXT,
    "encryptedPassword" TEXT,
    "playlistUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrialProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRequest" (
    "id" TEXT NOT NULL,
    "userEmail" TEXT NOT NULL,
    "userName" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "upiRef" TEXT,
    "screenshotB64" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "adminNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserNotification_profileId_notificationId_key" ON "UserNotification"("profileId", "notificationId");

-- CreateIndex
CREATE UNIQUE INDEX "StreamProfile_contentType_contentId_key" ON "StreamProfile"("contentType", "contentId");

-- CreateIndex
CREATE UNIQUE INDEX "User_trialUsername_key" ON "User"("trialUsername");

-- AddForeignKey
ALTER TABLE "UserNotification" ADD CONSTRAINT "UserNotification_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserNotification" ADD CONSTRAINT "UserNotification_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StreamProfile" ADD CONSTRAINT "StreamProfile_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
