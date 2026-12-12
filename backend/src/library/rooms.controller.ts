import { BadRequestException, Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

// Volatile presence for public broadcasts only. No stream URLs, private
// titles, messages or user identifiers are returned to other viewers.
const channels = ['world', 'arabic', 'international'];
type Viewer = { room: string; seen: number; reaction?: string; at?: number };
type Session = { user: { userId: string } };

@Controller('rooms')
@UseGuards(JwtAuthGuard)
export class RoomsController {
  private readonly viewers = new Map<string, Viewer>();

  @Get()
  list() {
    const now = Date.now();
    for (const [key, value] of this.viewers) {
      if (now - value.seen > 45000) this.viewers.delete(key);
    }
    return channels.map(room => {
      const members = [...this.viewers.values()].filter(x => x.room === room);
      const reactions = members.filter(x => x.reaction && now - (x.at || 0) < 15000)
        .sort((a, b) => b.at! - a.at!).slice(0, 8).map(x => x.reaction);
      return { room, count: members.length, reactions };
    });
  }

  @Post(':room')
  update(@Request() req: Session, @Param('room') room: string, @Body() body: { reaction?: string; leave?: boolean }) {
    if (!channels.includes(room)) throw new BadRequestException('Unknown broadcast');
    const id = req.user.userId;
    const viewer = this.viewers.get(id);
    if (body?.leave) {
      if (viewer?.room === room) this.viewers.delete(id);
    } else {
      const next: Viewer = viewer?.room === room ? viewer : { room, seen: 0 };
      next.seen = Date.now();
      if (body?.reaction && ['heart', 'clap', 'wow'].includes(body.reaction)) {
        next.reaction = body.reaction;
        next.at = next.seen;
      }
      this.viewers.set(id, next);
    }
    return this.list();
  }
}
