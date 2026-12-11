
from math import hypot

WRIST = 0
# (tip, pip) for index, middle, ring, pinky
FINGERS = {"Index": (8, 6), "Middle": (12, 10), "Ring": (16, 14), "Pinky": (20, 18)}
THUMB_TIP, THUMB_IP, PINKY_MCP = 4, 3, 17


def _dist(a, b):
    return hypot(a.x - b.x, a.y - b.y)


def fingers_up(landmarks):
    wrist = landmarks[WRIST]
    state = {}
    # Thumb: tip farther from the pinky base than the thumb's own IP joint.
    state["Thumb"] = _dist(landmarks[THUMB_TIP], landmarks[PINKY_MCP]) > _dist(
        landmarks[THUMB_IP], landmarks[PINKY_MCP]
    )
    for name, (tip, pip) in FINGERS.items():
        state[name] = _dist(landmarks[tip], wrist) > _dist(landmarks[pip], wrist)
    return state


def count_fingers(landmarks):
    return sum(fingers_up(landmarks).values())
