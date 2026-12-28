# Sourced by the sheet_*.sh scripts from pipeline/maps. SAMPLES and the renderer's own variables are passed through
BLENDER=${BLENDER:-"$HOME/opt/blender-5.3.0-linux-x64/blender"}

render() {  # <scene> <view> <picture>
  "$BLENDER" -b --factory-startup -P scripts/blender_render.py -- $1 $2 $3 ${SAMPLES:-128} 2>&1
}
