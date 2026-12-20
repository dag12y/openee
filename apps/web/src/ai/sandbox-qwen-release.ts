// Pin every browser download to an immutable Hugging Face Hub revision.
export const sandboxQwenRevision = '82e81b1dbf3f7fa1066f2c6d83e888471e554074';
const releaseRoot = `https://huggingface.co/dag12yi/openee-circuit-qwen/resolve/${sandboxQwenRevision}/`;
export const sandboxQwenRoot = import.meta.env.DEV && import.meta.env.VITE_OPENEE_SANDBOX_QWEN_ROOT
  ? import.meta.env.VITE_OPENEE_SANDBOX_QWEN_ROOT
  : releaseRoot;
