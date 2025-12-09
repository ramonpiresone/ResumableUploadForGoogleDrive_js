import { jest } from '@jest/globals';
import { ResumableUploadToGoogleDrive } from './index.js';

// Mock Fetch
global.fetch = jest.fn();

// Mock FileReader
// With jsdom, we have a real FileReader, but we might want to mock it for control?
// Or we can rely on jsdom's implementation if it works with Blob/File.
// Let's stick to our mock for deterministic behavior in tests or let jsdom handle it?
// The previous mock was overriding global.FileReader.
class MockFileReader {
  readAsArrayBuffer(blob) {
    setTimeout(() => {
      this.result = new ArrayBuffer(blob.size);
      if (this.onload) this.onload();
    }, 10);
  }
}
global.FileReader = MockFileReader;

describe('ResumableUploadToGoogleDrive', () => {
  let uploader;
  const mockFile = {
    name: 'test.txt',
    size: 100,
    type: 'text/plain',
    slice: jest.fn().mockReturnValue(new Blob(['test'])), // Blob works now with jsdom
  };
  const mockResource = {
    file: mockFile,
    accessToken: 'mock-token',
  };

  beforeEach(() => {
    uploader = new ResumableUploadToGoogleDrive();
    fetch.mockClear();
    mockFile.slice.mockClear();
  });

  test('should initialize correctly', () => {
    expect(uploader).toBeDefined();
    expect(uploader.chunkSize).toBe(52428800);
  });

  test('should start upload process successfully', async () => {
    // Mock the chain of fetch calls
    // 1. init (optional convertToGoogleDocs check - not triggered by default)
    // 2. getLocation (POST)
    fetch.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        headers: { get: () => 'https://upload-url' },
        json: () => Promise.resolve({}),
      })
    );

    // 3. uploadChunk (PUT)
    fetch.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        json: () => Promise.resolve({ id: 'file-id' }),
      })
    );

    const callback = jest.fn();

    await uploader.Do(mockResource, callback);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(callback).toHaveBeenCalledWith({ status: 'Done', result: { id: 'file-id' } }, null);
  });

  test('should handle initialization errors (missing params)', async () => {
    const callback = jest.fn();
    await uploader.Do({}, callback);
    expect(callback).toHaveBeenCalledWith(null, expect.objectContaining({ Error: expect.stringContaining('required parameters') }));
  });

  test('should handle convertToGoogleDocs', async () => {
    const resourceWithConversion = {
      ...mockResource,
      convertToGoogleDocs: true,
    };

    // 1. init -> fetch importFormats
    fetch.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        json: () => Promise.resolve({
          importFormats: {
            'text/plain': ['application/vnd.google-apps.document']
          }
        }),
      })
    );

    // 2. getLocation
    fetch.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        headers: { get: () => 'https://upload-url' },
        json: () => Promise.resolve({}),
      })
    );

    // 3. uploadChunk
    fetch.mockImplementationOnce(() =>
      Promise.resolve({
        status: 200,
        json: () => Promise.resolve({ id: 'file-id-converted' }),
      })
    );

    const callback = jest.fn();
    await uploader.Do(resourceWithConversion, callback);

    // Check if fetch was called for importFormats
    expect(fetch).toHaveBeenNthCalledWith(1,
      expect.stringContaining('about?fields=importFormats'),
      expect.anything()
    );

    // Verify fileType was updated in internal object (indirectly verified by flow success)
    expect(callback).toHaveBeenCalledWith({ status: 'Done', result: { id: 'file-id-converted' } }, null);
  });
});
