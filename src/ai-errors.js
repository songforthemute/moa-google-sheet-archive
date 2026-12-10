export class ModelBusyError extends Error {
  constructor() {
    super("다른 화면에서 AI를 사용 중입니다.");
  }
}

export function suggestionFailure(error) {
  if (error instanceof ModelBusyError) return { text: error.message, settings: false };
  return { text: "AI 실행에 실패했습니다. 설정에서 호환성과 설치 상태를 확인해 주세요.", settings: true };
}
