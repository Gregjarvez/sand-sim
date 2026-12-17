import { sandChange } from './sandChange.ts'

export type ScanRequest = Parameters<typeof sandChange>

self.onmessage = ({ data }: MessageEvent<ScanRequest>) => self.postMessage(sandChange(...data))
