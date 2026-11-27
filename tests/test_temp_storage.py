import os, time
from ytdl_app.temp_storage import TempStorage


def test_job_dirs_are_unique_and_inside_root(tmp_path):
    s = TempStorage(tmp_path / "root")
    a, b = s.new_job_dir(), s.new_job_dir()
    assert a != b and s.contains(a) and s.contains(b)


def test_contains_rejects_traversal_and_outside(tmp_path):
    s = TempStorage(tmp_path / "root")
    d = s.new_job_dir()
    assert not s.contains(d / ".." / ".." / "etc")
    assert not s.contains(tmp_path)
    assert not s.contains("/etc/passwd")


def test_remove_deletes_dir_but_refuses_outside_paths(tmp_path):
    s = TempStorage(tmp_path / "root")
    d = s.new_job_dir(); (d / "f.bin").write_bytes(b"x")
    outside = tmp_path / "keep"; outside.mkdir()
    s.remove(outside); assert outside.exists()
    s.remove(s.root); assert s.root.exists()
    s.remove(d); assert not d.exists()


def test_symlink_escape_is_rejected(tmp_path):
    s = TempStorage(tmp_path / "root")
    target = tmp_path / "secret"; target.mkdir()
    link = s.root / "job-link"
    try:
        os.symlink(target, link)
    except OSError:
        return
    assert not s.contains(link)


def test_sweep_removes_only_old_job_dirs(tmp_path):
    s = TempStorage(tmp_path / "root")
    old, new = s.new_job_dir(), s.new_job_dir()
    past = time.time() - 9999
    os.utime(old, (past, past))
    other = s.root / "unrelated"; other.mkdir()
    assert s.sweep_stale(3600) == 1
    assert not old.exists() and new.exists() and other.exists()
