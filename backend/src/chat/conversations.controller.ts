import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { ChatService } from './chat.service.js';
import { ConversationsService } from './conversations.service.js';
import { CreateConversationDto } from './dto/create-conversation.dto.js';
import { SendMessageDto } from './dto/send-message.dto.js';

// Shown to the user. The technical reason only goes to the server log.
const ANSWER_FAILED_MESSAGE =
  'The answer could not be generated. Please try again.';

@Controller('conversations')
export class ConversationsController {
  private readonly logger = new Logger(ConversationsController.name);

  constructor(
    private readonly conversations: ConversationsService,
    private readonly chat: ChatService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.conversations.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateConversationDto) {
    return this.conversations.create(user.id, dto);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.conversations.findOne(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.conversations.remove(user.id, id);
  }

  // The answer is streamed as Server-Sent Events: "event: <type>\ndata: <json>\n\n" blocks.
  // Nest's @Sse() decorator only supports GET, so this handler writes the response itself (@Res()).
  @Post(':id/messages')
  async sendMessage(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
    @Res() res: Response,
  ): Promise<void> {
    await this.chat.assertConversation(user.id, id);

    // 'close' fires when the connection ends. Before res.end() that means the client left
    // (closed the tab, navigated away), so the model call is aborted and nothing is saved.
    const disconnect = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        disconnect.abort();
      }
    });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    try {
      for await (const event of this.chat.answer(
        user.id,
        id,
        dto,
        disconnect.signal,
      )) {
        writeEvent(res, event.type, event.data);
      }
    } catch (error) {
      if (disconnect.signal.aborted) {
        // Expected: nobody is listening any more, so there is nothing to report.
        this.logger.log(`Client left conversation ${id}; answer aborted`);
        return;
      }
      // The 200 status is already sent, so the error can only travel as an event.
      this.logger.error(
        `Answering in conversation ${id} failed`,
        error instanceof Error ? error.stack : String(error),
      );
      writeEvent(res, 'error', { message: ANSWER_FAILED_MESSAGE });
    } finally {
      res.end();
    }
  }
}

function writeEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
