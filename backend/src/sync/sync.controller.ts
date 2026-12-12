import { Controller, Post, Get, Param, UseGuards, Request, NotFoundException, BadRequestException } from '@nestjs/common';
import { SyncService } from './sync.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { validAdminKey } from '../auth/admin-key.guard';
import { PrismaService } from '../prisma/prisma.service';
import { XtreamAdapter } from '../providers/adapters/xtream.adapter';
import { M3UAdapter } from '../providers/adapters/m3u.adapter';
import { decryptString } from '../utils/crypto.util';

@Controller('sync')
@UseGuards(JwtAuthGuard)
export class SyncController {
  constructor(private syncService: SyncService, private prisma: PrismaService) {}

  private async owned(req: any, id: string) {
    const shared = ['demo@ipgenz.com', 'trial_master@ipgenz.com'];
    const admin = validAdminKey(req.headers?.['x-admin-key']);
    const provider = await this.prisma.provider.findFirst({
      where: { id, OR: [
        { userId: req.user.userId, user: { email: { notIn: shared } } },
        ...(admin ? [{ user: { email: { in: shared } } }] : []),
      ] },
    });
    if (!provider) throw new NotFoundException('Provider not found');
    return provider;
  }

  @Post(':providerId')
  async triggerSync(@Request() req: any, @Param('providerId') id: string) {
    const provider = await this.owned(req, id);
    const adapter = provider.providerType === 'XTREAM'
      ? new XtreamAdapter(provider.serverUrl!, provider.username!, decryptString(provider.encryptedPassword!))
      : provider.providerType === 'M3U' ? new M3UAdapter(provider.playlistUrl!) : null;
    if (!adapter) throw new BadRequestException('Unsupported provider type');
    void this.syncService.syncProvider(id, adapter).catch(() => {});
    return { status: 'SYNCING' };
  }

  @Get(':providerId/progress')
  async getSyncProgress(@Request() req: any, @Param('providerId') id: string) {
    const provider = await this.owned(req, id);
    const progress = this.syncService.getProgress(id);
    if (progress) return progress;
    const failed = provider.status === 'ERROR' || provider.status === 'SYNCING';
    return {
      status: failed ? 'ERROR' : 'COMPLETED',
      step: failed ? 'Sync incomplete' : 'Saved',
      message: failed ? 'Check the provider connection and try syncing again.' : 'Catalog saved.',
      totalItems: 1, processedItems: failed ? 0 : 1,
    };
  }

  @Post(':providerId/stop')
  async stopSync(@Request() req: any, @Param('providerId') id: string) {
    await this.owned(req, id);
    this.syncService.stopSync(id);
    return { status: 'STOPPING' };
  }
}
