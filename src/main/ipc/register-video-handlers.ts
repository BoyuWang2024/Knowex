/** Video IPC registrar; validates renderer input, trusts only app frames, and delegates all work to VideoService. */
import { z } from 'zod'
import { BrowserWindow, dialog } from 'electron'
import { videoIdSchema } from '../../shared/contracts/schemas/video'
import { LOCAL_VIDEO_TYPES } from '../video/local-video-stream'
import { saveVideoConversationInputSchema, askVideoInputSchema, captureVideoFrameInputSchema, completeVideoAgentAskInputSchema, importTranscriptInputSchema, openVideoInputSchema, updateVideoKnowledgeInputSchema, updateVideoPositionInputSchema, videoAgentAskInputSchema } from '../../shared/contracts/ipc'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppServices } from '../app-services'
import { registerTrustedHandler } from './trusted-ipc-sender'

export function registerVideoHandlers({ video, agentSessions, repository }: AppServices): void {
  registerTrustedHandler(IPC_CHANNELS.videoOpen, (_, input: unknown) => video.open(openVideoInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoOpenLocal, async (event) => {
    // A picker may outlive a workspace switch. Its result belongs to the root
    // selected before showing it, just like the document picker workflow.
    const workspacePath = await repository.ensureWorkspace()
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = { properties: ['openFile'], filters: [{ name: 'Video', extensions: Object.keys(LOCAL_VIDEO_TYPES).map(ext => ext.slice(1)) }] }
    const selected = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
    return selected.canceled || !selected.filePaths[0] ? null : video.openLocal(selected.filePaths[0], workspacePath)
  })
  registerTrustedHandler(IPC_CHANNELS.videoOpenRecent, (_, input: unknown) => video.openRecent(videoIdSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoList, () => video.list())
  registerTrustedHandler(IPC_CHANNELS.videoUpdatePosition, (_, input: unknown) => video.updatePosition(updateVideoPositionInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoCaptureFrame, (event, input: unknown) => video.captureFrame(event.sender, captureVideoFrameInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoAsk, (_, input: unknown) => video.ask(askVideoInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoAgentAskStart, async (event, input: unknown) => {
    const parsed = videoAgentAskInputSchema.parse(input)
    return agentSessions.startWithPreparation(event.sender, () => video.prepareAgentAsk(parsed), {
      requestId: parsed.requestId,
      hooks: prepared => ({
        onStarted: (requestId) => video.registerPendingAgentAsk(requestId, event.sender.id, prepared),
        onTerminal: (requestId, terminal, delivered) => {
          if (!delivered || terminal.type !== 'completed') video.discardAgentAsk(requestId)
          else video.recordAgentCompletion(requestId, terminal.output)
        }
      })
    })
  })
  registerTrustedHandler(IPC_CHANNELS.videoAgentAskComplete, (event, input: unknown) => video.completeAgentAsk(completeVideoAgentAskInputSchema.parse(input), event.sender.id))
  registerTrustedHandler(IPC_CHANNELS.videoCancelAsk, (_, input: unknown) => {
    const { requestId } = z.object({ requestId: z.string().trim().min(1).max(120) }).parse(input)
    return video.cancel(requestId)
  })
  registerTrustedHandler(IPC_CHANNELS.videoKnowledgeList, (_, videoId: unknown) => video.listKnowledge(videoIdSchema.parse(videoId)))
  registerTrustedHandler(IPC_CHANNELS.videoConversationSave, (_, input: unknown) => video.saveConversation(saveVideoConversationInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoKnowledgeUpdate, (_, input: unknown) => video.updateKnowledge(updateVideoKnowledgeInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoTranscriptImport, (_, input: unknown) => video.importTranscript(importTranscriptInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.videoTranscriptWindow, (_, input: unknown) => {
    const parsed = z.object({
      videoId: videoIdSchema,
      timestampSeconds: z.number().min(0).max(24 * 60 * 60)
    }).parse(input)
    return video.transcriptWindow(parsed.videoId, parsed.timestampSeconds)
  })
}
