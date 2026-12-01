import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("png");
Config.setCodec("h264");
Config.setPixelFormat("yuv420p");
// GPU-backed WebGL through ANGLE: the scene has soft shadows, environment lighting and depth of field.
Config.setChromiumOpenGlRenderer("angle");
Config.setConcurrency(3);
Config.setOverwriteOutput(true);
