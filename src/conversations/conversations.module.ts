import { Module } from '@nestjs/common';
import { ChannelsModule } from '../channels/channels.module';
import { ConversationsController } from './conversations.controller';

@Module({
  imports: [ChannelsModule],
  controllers: [ConversationsController],
})
export class ConversationsModule {}
