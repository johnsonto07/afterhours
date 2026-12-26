// Bundles the parts of the pinned Three.js release that the 3D room uses into one
// committed file, so the site deploys as plain static files. Run after changing the
// version in package.json or the list below.
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const parts = ['WebGLRenderer', 'Scene', 'PerspectiveCamera', 'Color', 'Fog', 'Group', 'Mesh', 'InstancedMesh', 'InstancedBufferAttribute', 'BufferGeometry', 'BufferAttribute',
  'BoxGeometry', 'PlaneGeometry', 'CylinderGeometry', 'ConeGeometry', 'IcosahedronGeometry', 'OctahedronGeometry', 'CircleGeometry', 'TorusGeometry', 'SphereGeometry',
  'MeshLambertMaterial', 'MeshBasicMaterial', 'ShaderMaterial', 'HemisphereLight', 'DirectionalLight', 'PointLight', 'SpotLight', 'Vector3', 'Matrix4', 'Quaternion', 'Euler',
  'AdditiveBlending', 'DoubleSide', 'BackSide', 'DynamicDrawUsage', 'CatmullRomCurve3', 'ACESFilmicToneMapping']
const { version } = JSON.parse(await readFile(new URL('../node_modules/three/package.json', import.meta.url)))
await build({
  stdin: { contents: `export { ${parts.join(', ')} } from 'three'`, resolveDir: new URL('..', import.meta.url).pathname },
  bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'inline', outfile: 'vendor/three.js',
  banner: { js: `/* Three.js ${version}, MIT License, Copyright 2010-2026 three.js authors. Built by scripts/vendor-three.mjs. */` }
})
console.log('vendor/three.js built from three ' + version)
