import { mock } from 'node:test';
export const runtime = new URL('./application/runtime/', import.meta.resolve('alemonjs'));

export async function consoleSession() {
  const { authenticate } = await import(new URL('console/auth.js', runtime));
  let output = '';
  const capture = mock.method(process.stderr, 'write', (text) => {
    output += text;
    return true;
  });
  try {
    const { id } = await authenticate('auth-code', '', {});
    const value = output.match(/管理验证码：(\d{8})/)[1];
    const { token } = await authenticate('auth-login', '', { method: 'code', id, value });
    return token;
  } finally {
    capture.mock.restore();
  }
}
