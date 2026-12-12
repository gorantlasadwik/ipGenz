import { Controller, Post, Get, BadRequestException, ConflictException, Delete, Body, Param, UseGuards, Request, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProviderType } from '@prisma/client';
import { encryptString } from '../utils/crypto.util';
import { providerUrl } from './provider-http';
import { UsersService } from '../users/users.service';

@Controller('providers')
@UseGuards(JwtAuthGuard)
export class ProvidersController {
  constructor(private prisma: PrismaService) {}

  @Post()
  async createProvider(@Request() req: any, @Body() body: {
    providerName: string;
    providerType: ProviderType;
    serverUrl?: string;
    username?: string;
    password?: string;
    playlistUrl?: string;
    allowHttp?: boolean;
  }) {
    if (req.user.isPremiumTrial || ['demo@ipgenz.com', 'trial_master@ipgenz.com'].includes(req.user.email)) {
      throw new ForbiddenException('Use a private account to save providers.');
    }
    const userId = req.user.userId;
    const providerName = body.providerName?.trim();
    const providerType = body.providerType;
    if (!providerName || !['XTREAM', 'M3U'].includes(providerType)) {
      throw new BadRequestException('Choose a provider type and give the source a name.');
    }
    const xtream = providerType === 'XTREAM';
    const serverUrl = xtream ? providerUrl(body.serverUrl || '', true) : null;
    const username = xtream ? body.username?.trim() : null;
    const playlistUrl = xtream ? null : providerUrl(body.playlistUrl || '');
    if ((serverUrl ?? playlistUrl)?.startsWith('http://') && body.allowHttp !== true) {
      throw new BadRequestException('Confirm that this provider can receive your connection details over unencrypted HTTP.');
    }
    if (xtream && (!username || !body.password)) throw new BadRequestException('Enter your username and password.');
    const existing = await this.prisma.provider.findFirst({
      where: { userId, providerType, serverUrl, username, playlistUrl }, select: { id: true },
    });
    if (existing) throw new ConflictException('This provider is already saved. Use Sync to refresh it.');
    return this.prisma.provider.create({
      data: {
        userId, providerName, providerType, username, serverUrl, playlistUrl,
        encryptedPassword: xtream ? encryptString(body.password!) : null,
        status: 'ACTIVE',
      },
      select: {
        id: true,
        providerName: true,
        providerType: true,
        status: true,
        lastSyncAt: true,
        createdAt: true,
      }
    });
  }

  @Get()
  async getProviders(@Request() req: any) {
    const userId = req.user.isPremiumTrial
      ? (UsersService.trialMasterUserId || req.user.userId)
      : req.user.userId;

    return this.prisma.provider.findMany({
      where: { userId },
      select: {
        id: true,
        providerName: true,
        providerType: true,
        status: true,
        lastSyncAt: true,
        createdAt: true,
        _count: {
          select: {
            liveChannels: true,
            movies: true,
            series: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get(':id')
  async getProvider(@Request() req: any, @Param('id') id: string) {
    const userId = req.user.isPremiumTrial
      ? (UsersService.trialMasterUserId || req.user.userId)
      : req.user.userId;

    return this.prisma.provider.findFirst({
      where: { id, userId },
      select: {
        id: true,
        providerName: true,
        providerType: true,
        status: true,
        lastSyncAt: true,
        createdAt: true,
        _count: {
          select: {
            liveChannels: true,
            movies: true,
            series: true,
            liveCategories: true,
            movieCategories: true,
            seriesCategories: true,
          },
        },
      },
    });
  }

  @Delete(':id')
  async deleteProvider(@Request() req: any, @Param('id') id: string) {
    const demoUser = await this.prisma.user.findUnique({ where: { email: 'demo@ipgenz.com' } });
    if (req.user.userId === demoUser?.id) {
      throw new ForbiddenException('Demo users cannot delete providers');
    }

    // Verify ownership
    const provider = await this.prisma.provider.findFirst({
      where: { id, userId: req.user.userId },
    });
    if (!provider) {
      return { error: 'Provider not found' };
    }
    await this.prisma.provider.delete({ where: { id } });
    return { success: true };
  }
}
