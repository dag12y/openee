"""Submit a private, bounded pilot with no browser or production changes."""
import base64
import json
from pathlib import Path
import subprocess
import tempfile
import zlib

from qwen_data import BASE, REVISION, SYSTEM, expanded

ROOT = Path(__file__).parent
JOB = "dagmyibabe/openee-sandbox-qwen"


def assemble():
    payload = base64.b64encode(zlib.compress(json.dumps(expanded()).encode())).decode()
    config = (f"BASE={BASE!r}\nREVISION={REVISION!r}\nSYSTEM={SYSTEM!r}\n"
              f"import base64, zlib\ndata=json.loads(zlib.decompress(base64.b64decode({payload!r})))")
    program = (ROOT/"train_qwen.py").read_text().replace("# PILOT_CONFIG", config)
    compile(program, "kernel.py", "exec")
    return program


if __name__ == "__main__":
    metadata = dict(id=JOB, title="OpenEE Sandbox Qwen", code_file="kernel.py", language="python",
                    kernel_type="script", is_private=True, enable_gpu=True, enable_internet=True,
                    dataset_sources=[], competition_sources=[], kernel_sources=[])
    with tempfile.TemporaryDirectory() as folder:
        (Path(folder)/"kernel.py").write_text(assemble())
        (Path(folder)/"kernel-metadata.json").write_text(json.dumps(metadata))
        subprocess.run(["kaggle", "kernels", "push", "-p", folder, "--accelerator", "NvidiaTeslaT4",
                        "--timeout", "1800"], check=True)
