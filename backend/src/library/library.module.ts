import { PartyController } from './party.controller';
import { Module } from '@nestjs/common';
import { LibraryController } from './library.controller';
import { RoomsController } from './rooms.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [LibraryController, RoomsController, PartyController],
})
export class LibraryModule {}
