let mockCount = 0;
const mockStopRecording = jest.fn().mockResolvedValue(undefined);
jest.mock('expo-av', () => ({
  Audio: {
    RecordingOptionsPresets: { HIGH_QUALITY: {} },
    requestPermissionsAsync: jest.fn(),
    setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
    Recording: {
      createAsync: jest.fn(async () => {
        const uri = `file:///${++mockCount}.m4a`;
        return { recording: { stopAndUnloadAsync: mockStopRecording, getURI: () => uri } };
      }),
    },
  },
}));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../services/whisperService', () => ({
  transcribe: jest.fn(),
  warmWhisperToken: jest.fn(),
  WhisperError: class extends Error {},
}));

import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';
import { transcribe, WhisperError } from '../../services/whisperService';
import { useWhisper } from '../useWhisper';

const mockTranscribe = transcribe as jest.Mock;
const onText = jest.fn();
const onError = jest.fn();
let whisper: ReturnType<typeof useWhisper>;
let r: ReactTestRenderer;

function Harness() {
  whisper = useWhisper({ username: 'alice', onText, onError });
  return null;
}
const run = (fn: () => void) => act(async () => { fn(); await jest.advanceTimersByTimeAsync(0); });
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const start = () => run(() => { void whisper.start(); });
const stop = () => run(() => whisper.stop());

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockCount = 0;
  mockTranscribe.mockReset().mockResolvedValue('hello');
  (Audio.requestPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
  await act(async () => { r = create(<Harness />); });
});
afterEach(async () => {
  await act(async () => r.unmount());
  jest.useRealTimers();
});

it('records, types the words, then deletes the recording', async () => {
  await start();
  expect(whisper.state).toBe('recording');
  await wait(3000);
  await stop();
  expect(onText.mock.calls).toEqual([['hello']]);
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file:///1.m4a', { idempotent: true });
  expect(Audio.setAudioModeAsync).toHaveBeenLastCalledWith(expect.objectContaining({ allowsRecordingIOS: false }));
  expect(whisper.state).toBe('idle');
});

it('sends long dictation in pieces and types them in spoken order', async () => {
  let finishFirst = (_: string) => {};
  mockTranscribe.mockReturnValueOnce(new Promise(res => { finishFirst = res; })).mockResolvedValueOnce('second');
  await start();
  await wait(46_000);
  expect(mockTranscribe).toHaveBeenCalledTimes(1);
  await wait(5000);
  await stop();
  expect(whisper.state).toBe('transcribing');
  expect(onText).not.toHaveBeenCalled();
  await run(() => finishFirst('first'));
  expect(onText.mock.calls).toEqual([['first'], ['second']]);
  expect(whisper.state).toBe('idle');
});

it('ignores a second tap while starting, and a mis-tap', async () => {
  await run(() => { void whisper.start(); void whisper.start(); });
  expect(Audio.Recording.createAsync).toHaveBeenCalledTimes(1);
  await wait(200);
  await stop();
  expect(mockTranscribe).not.toHaveBeenCalled();
  expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(1);
  expect(whisper.state).toBe('idle');
});

it('stops recording and reports once when transcribing fails', async () => {
  mockTranscribe.mockRejectedValue(new WhisperError('Busy.'));
  await start();
  await wait(46_000);
  expect(onError.mock.calls).toEqual([['Busy.']]);
  expect(mockStopRecording).toHaveBeenCalledTimes(2);
  expect(onError).toHaveBeenCalledTimes(1);
  expect(whisper.state).toBe('idle');
});

it('explains a refused microphone, and can be started again', async () => {
  (Audio.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
  await start();
  expect(onError).toHaveBeenCalledWith(expect.stringContaining('microphone'));
  expect(Audio.Recording.createAsync).not.toHaveBeenCalled();
  await start();
  expect(whisper.state).toBe('recording');
});

it('turns the microphone off and sends nothing when the composer closes', async () => {
  await start();
  await wait(3000);
  await act(async () => { r.unmount(); await jest.advanceTimersByTimeAsync(0); });
  expect(mockStopRecording).toHaveBeenCalledTimes(1);
  expect(mockTranscribe).not.toHaveBeenCalled();
  expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(1);
});
