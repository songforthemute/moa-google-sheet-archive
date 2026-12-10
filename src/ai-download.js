import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { selectPack, modelDirectory } from "./ai-models.js";

const chunkSize = 16 * 1024 * 1024;
const invalid = () =>
  Error("파일 검증에 실패했습니다. 다시 다운로드해 주세요.");
const controller = new AbortController();
self.onmessage = async ({ data }) => {
  if (data.cancel) {
    controller.abort();
    return;
  }
  const pack = selectPack(data);
  let handle;
  try {
    const dir = await modelDirectory(pack, true);
    const spec = pack.files[0];
    const file = await dir.getFileHandle(spec.name, { create: true });
    handle = await file.createSyncAccessHandle();
    let offset = handle.getSize();
    if (offset > spec.size) {
      handle.truncate(0);
      offset = 0;
    }
    const hash = sha256.create();
    const buffer = new Uint8Array(Math.min(1024 * 1024, offset));
    for (let at = 0; at < offset; ) {
      const n = handle.read(
        buffer.subarray(0, Math.min(buffer.length, offset - at)),
        { at },
      );
      if (!n) throw invalid();
      hash.update(buffer.subarray(0, n));
      at += n;
    }
    const signal = controller.signal;
    while (offset < spec.size) {
      const end = Math.min(offset + chunkSize, spec.size) - 1;
      const res = await fetch(pack.base + spec.name + "?chunk=" + offset, {
        headers: { Range: "bytes=" + offset + "-" + end },
        signal,
        credentials: "omit",
        cache: "no-store",
      });
      if (
        res.status !== 206 ||
        res.headers.get("Content-Range") !==
          "bytes " + offset + "-" + end + "/" + spec.size
      )
        throw Error("모델 다운로드에 실패했습니다. 다시 시도해 주세요.");
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length !== end - offset + 1) throw invalid();
      signal.throwIfAborted();
      if (handle.write(bytes, { at: offset }) !== bytes.length)
        throw Error("모델을 저장할 공간이 부족합니다.");
      hash.update(bytes);
      handle.flush();
      offset = end + 1;
      self.postMessage({ done: offset });
    }
    if (bytesToHex(hash.digest()) !== spec.sha256) {
      handle.truncate(0);
      throw invalid();
    }
    handle.close();
    handle = null;
    await dir.getFileHandle("verified", { create: true });
    self.postMessage({ complete: true });
  } catch (e) {
    self.postMessage({
      error: e.message,
      cancelled: controller.signal.aborted,
    });
  } finally {
    handle?.close();
  }
};
