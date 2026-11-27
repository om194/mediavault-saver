from ytdl_app.lifecycle import LifecycleMonitor


class Clock:
    t = 0.0
    def __call__(self): return self.t


def make(active=False):
    c = Clock()
    return c, LifecycleMonitor(lambda: None, lambda: active, 8, 4, 60, clock=c)


def test_never_shuts_down_before_first_ping():
    c, m = make(); c.t = 500
    assert not m.should_shutdown()


def test_refresh_does_not_shut_down():
    c, m = make(); m.heartbeat("tab1"); c.t = 1; m.closing("tab1"); c.t = 2; m.heartbeat("tab1"); c.t = 20
    m.heartbeat("tab1")
    assert not m.should_shutdown()


def test_close_shuts_down_after_grace():
    c, m = make(); m.heartbeat("tab1"); c.t = 1; m.closing("tab1")
    c.t = 3; assert not m.should_shutdown()
    c.t = 6; assert m.should_shutdown()


def test_silent_tab_times_out():
    c, m = make(); m.heartbeat("tab1"); c.t = 9
    assert m.should_shutdown()


def test_second_tab_keeps_app_alive():
    c, m = make(); m.heartbeat("a"); m.heartbeat("b"); c.t = 1; m.closing("a"); c.t = 6; m.heartbeat("b")
    assert not m.should_shutdown()


def test_active_download_blocks_shutdown():
    c, m = make(active=True); m.heartbeat("a"); c.t = 99
    assert not m.should_shutdown()
