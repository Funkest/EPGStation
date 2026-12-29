import * as http from 'http';
import * as mapid from '../../../../node_modules/mirakurun/api';
import Reserve from '../../../db/entities/Reserve';

interface IRecordingStreamCreator {
    setTuner(tuners: mapid.TunerDevice[]): void;
    create(reserve: Reserve, abortSignal: AbortSignal): Promise<http.IncomingMessage>;
    changeEndAt(reserve: Reserve): void;
}

namespace IRecordingStreamCreator {
    export const PREP_TIME = 15 * 1000;

    /**
     * stream の応答を待つ時間の上限 (ms)
     * mirakurun は番組が放送波上で始まるまで応答しないため, PREP_TIME より十分に長くする
     */
    export const RESPONSE_TIMEOUT = 30 * 1000;
}

export default IRecordingStreamCreator;
