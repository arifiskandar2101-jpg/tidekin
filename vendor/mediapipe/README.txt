MediaPipe Tasks Vision 0.10.35 (Apache-2.0, see LICENSE) and three models
from Google's MediaPipe model storage (all Apache-2.0):
  magic_touch.tflite            interactive segmentation
    https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite
  efficientnet_lite0.tflite     image classifier (ImageNet; used to find the fish)
    https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/int8/latest/efficientnet_lite0.tflite
  blaze_face_short_range.tflite face detector (keeps the angler out of the cut-out)
    https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite
Loaded only when the fish cut-out tool is used; cached for offline use after that.
