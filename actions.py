
class Actions:
    def __init__(self, dry_run=False):
        self.dry_run = dry_run
        self.log = []
        self._pg = None
        if not dry_run:
            import pyautogui
            pyautogui.PAUSE = 0
            pyautogui.FAILSAFE = True  
            self._pg = pyautogui

    def screen_size(self):
        return (1920, 1080) if self.dry_run else tuple(self._pg.size())

    def _do(self, name, *args):
        self.log.append((name, *args))
        if self.dry_run:
            print("[dry-run]", name, *args)

    def move(self, x, y):
        self._do("move", int(x), int(y))
        if not self.dry_run:
            self._pg.moveTo(int(x), int(y))

    def click(self):
        self._do("click")
        if not self.dry_run:
            self._pg.click()

    def key(self, name):
        self._do("key", name)
        if not self.dry_run:
            self._pg.press(name)

    def volume(self, steps):
        name = "volumeup" if steps > 0 else "volumedown"
        self._do("volume", steps)
        if not self.dry_run:
            self._pg.press(name, presses=abs(steps))

    def scroll(self, amount):
        self._do("scroll", int(amount))
        if not self.dry_run:
            self._pg.scroll(int(amount))
