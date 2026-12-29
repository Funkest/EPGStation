import * as aribts from 'aribts';
import * as stream from 'stream';

export default interface IDropCheckerModel {
    prepare(logDirPath: string, srcFilePath: string): Promise<void>;
    attach(srcFilePath: string, readableStream: stream.Readable): void;
    stop(): Promise<void>;
    getFilePath(): string | null;
    getResult(): Promise<aribts.Result>;
}
