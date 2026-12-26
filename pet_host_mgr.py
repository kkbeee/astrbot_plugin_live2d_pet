"""Windows 轻量 WebView2 透明桌面宿主（PetHost.exe）进程生命周期管理。"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from typing import Any

CREATE_NO_WINDOW = 0x08000000


class PetHostManager:
    """负责启停 PetHost.exe，确保总开关关闭或插件卸载时零残留进程。"""

    def __init__(self, plugin_dir: Path, data_dir: Path):
        self.plugin_dir = plugin_dir
        self.data_dir = data_dir
        self.pid_file = data_dir / "pet_host.pid"
        self.proc: subprocess.Popen | None = None

    @property
    def exe_path(self) -> Path:
        local = self.plugin_dir / "pet_host" / "bin" / "PetHost.exe"
        return local

    def _read_pid_file(self) -> int | None:
        try:
            if self.pid_file.exists():
                val = int(self.pid_file.read_text(encoding="utf-8").strip())
                return val if val > 0 else None
        except Exception:
            pass
        return None

    def _write_pid_file(self, pid: int) -> None:
        try:
            self.data_dir.mkdir(parents=True, exist_ok=True)
            tmp = self.data_dir / f"pet_host.{os.getpid()}.pid.tmp"
            tmp.write_text(str(pid), encoding="utf-8")
            os.replace(tmp, self.pid_file)
        except Exception:
            pass

    def _clear_pid_file(self) -> None:
        try:
            if self.pid_file.exists():
                self.pid_file.unlink()
        except Exception:
            pass

    @staticmethod
    def _pid_alive(pid: int) -> bool:
        if pid <= 0:
            return False
        if sys.platform != "win32":
            try:
                os.kill(pid, 0)
                return True
            except OSError:
                return False
        try:
            res = subprocess.run(
                ["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"],
                capture_output=True,
                text=True,
                timeout=3,
                creationflags=CREATE_NO_WINDOW,
            )
            out = (res.stdout or "").strip()
            return bool(out and "PetHost" in out)
        except Exception:
            return False

    def is_running(self) -> bool:
        if self.proc is not None and self.proc.poll() is None:
            return True
        pid = self._read_pid_file()
        if pid and self._pid_alive(pid):
            return True
        return False

    def current_pid(self) -> int | None:
        if self.proc is not None and self.proc.poll() is None:
            return self.proc.pid
        pid = self._read_pid_file()
        if pid and self._pid_alive(pid):
            return pid
        return None

    def start(self, url: str, cfg: dict[str, Any]) -> dict[str, Any]:
        exe = self.exe_path
        if not exe.exists():
            return {"ok": False, "state": "missing", "error": f"未找到桌面宿主程序：{exe}"}
        if self.is_running():
            return {"ok": True, "state": "already", "pid": self.current_pid()}

        win = cfg.get("window") or {}
        perf = cfg.get("performance") or {}
        wv_data = self.data_dir / "webview2_user_data"
        wv_data.mkdir(parents=True, exist_ok=True)

        args = [
            str(exe),
            "--url",
            url,
            "--width",
            str(int(win.get("width") or 360)),
            "--height",
            str(int(win.get("height") or 500)),
            "--x",
            str(int(win.get("x") if win.get("x") is not None else -1)),
            "--y",
            str(int(win.get("y") if win.get("y") is not None else -1)),
            "--topmost",
            "1" if win.get("topmost", True) else "0",
            "--click-through",
            "1" if win.get("click_through_lock", False) else "0",
            "--fullscreen-pause",
            "1" if perf.get("fullscreen_pause", True) else "0",
            "--music-rhythm",
            "1" if (cfg.get("audio") or {}).get("enable_music_rhythm", True) else "0",
            "--user-data-dir",
            str(wv_data),
        ]
        try:
            kwargs: dict[str, Any] = {
                "cwd": str(exe.parent),
                "stdin": subprocess.DEVNULL,
                "stdout": subprocess.DEVNULL,
                "stderr": subprocess.DEVNULL,
            }
            if sys.platform == "win32":
                kwargs["creationflags"] = CREATE_NO_WINDOW
            self.proc = subprocess.Popen(args, **kwargs)
            self._write_pid_file(self.proc.pid)
            return {"ok": True, "state": "started", "pid": self.proc.pid}
        except Exception as e:  # noqa: BLE001
            self.proc = None
            return {"ok": False, "state": "error", "error": str(e)}

    def stop(self) -> dict[str, Any]:
        pids: set[int] = set()
        if self.proc is not None and self.proc.poll() is None:
            pids.add(self.proc.pid)
        file_pid = self._read_pid_file()
        if file_pid:
            pids.add(file_pid)

        killed = False
        for pid in pids:
            if not self._pid_alive(pid):
                continue
            try:
                if sys.platform == "win32":
                    subprocess.run(
                        ["taskkill", "/PID", str(pid), "/T", "/F"],
                        capture_output=True,
                        timeout=5,
                        creationflags=CREATE_NO_WINDOW,
                    )
                else:
                    os.kill(pid, 15)
                killed = True
            except Exception:
                if self.proc is not None and self.proc.pid == pid:
                    try:
                        self.proc.kill()
                        killed = True
                    except Exception:
                        pass

        self.proc = None
        self._clear_pid_file()
        return {"ok": True, "state": "closed" if killed else "already_stopped"}
