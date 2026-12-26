import { isSoftwareRenderer } from '#lib/domain/wave-background.js';
import type { CoverUv } from '#lib/domain/spring-meadow.js';
import { MEADOW_FRAGMENT, MEADOW_VERTEX } from './spring-meadow-shader.js';

export interface SpringMeadowRenderer {
	setImage(img: HTMLImageElement): void;
	resize(width: number, height: number): void;
	draw(opts: { time: number; cover: CoverUv; wind: number; sunbeam: number; night: number }): void;
	destroy(): void;
}

/**
 * WebGL1 single-triangle renderer for the animated Spring Meadow background.
 * Returns null on automated browsers or CPU-only software renderers so headless CI never starves.
 */
export function createSpringMeadowRenderer(canvas: HTMLCanvasElement): SpringMeadowRenderer | null {
	if (navigator.webdriver) return null;
	const gl = canvas.getContext('webgl', {
		antialias: false,
		alpha: false,
		powerPreference: 'low-power'
	});
	if (!gl) return null;
	const info = gl.getExtension('WEBGL_debug_renderer_info');
	const names = [gl.getParameter(gl.RENDERER), gl.getParameter(gl.VENDOR)];
	if (info) names.push(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
	if (isSoftwareRenderer(...names.map((n) => (typeof n === 'string' ? n : null)))) {
		gl.getExtension('WEBGL_lose_context')?.loseContext();
		return null;
	}

	const program = gl.createProgram();
	const shaders = [
		[gl.VERTEX_SHADER, MEADOW_VERTEX],
		[gl.FRAGMENT_SHADER, MEADOW_FRAGMENT]
	].map(([type, src]) => {
		const s = gl.createShader(type as number)!;
		gl.shaderSource(s, src as string);
		gl.compileShader(s);
		return s;
	});

	const texture = gl.createTexture();
	const buffer = gl.createBuffer();

	const destroy = () => {
		if (texture) gl.deleteTexture(texture);
		if (buffer) gl.deleteBuffer(buffer);
		shaders.forEach((s) => gl.deleteShader(s));
		gl.deleteProgram(program);
		gl.getExtension('WEBGL_lose_context')?.loseContext();
	};

	if (shaders.some((s) => !gl.getShaderParameter(s, gl.COMPILE_STATUS))) {
		destroy();
		return null;
	}

	shaders.forEach((s) => gl.attachShader(program, s));
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		destroy();
		return null;
	}
	gl.useProgram(program);

	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const loc = gl.getAttribLocation(program, 'a');
	gl.enableVertexAttribArray(loc);
	gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	// Seed a 1x1 sage pixel until the WebP texture finishes decoding.
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		gl.RGBA,
		1,
		1,
		0,
		gl.RGBA,
		gl.UNSIGNED_BYTE,
		new Uint8Array([228, 236, 218, 255])
	);

	const uTex = gl.getUniformLocation(program, 'uTex');
	const uRes = gl.getUniformLocation(program, 'uRes');
	const uCover = gl.getUniformLocation(program, 'uCover');
	const uTime = gl.getUniformLocation(program, 'uTime');
	const uWind = gl.getUniformLocation(program, 'uWind');
	const uSunbeam = gl.getUniformLocation(program, 'uSunbeam');
	const uNight = gl.getUniformLocation(program, 'uNight');
	gl.uniform1i(uTex, 0);

	let hasImage = false;

	return {
		setImage(img) {
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
			hasImage = true;
		},
		resize(width, height) {
			canvas.width = width;
			canvas.height = height;
			gl.viewport(0, 0, width, height);
		},
		draw({ time, cover, wind, sunbeam, night }) {
			if (!hasImage) return;
			gl.uniform2f(uRes, canvas.width, canvas.height);
			gl.uniform4f(uCover, cover.scaleX, cover.scaleY, cover.offsetX, cover.offsetY);
			gl.uniform1f(uTime, time);
			gl.uniform1f(uWind, wind);
			gl.uniform1f(uSunbeam, sunbeam);
			gl.uniform1f(uNight, night);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
		destroy
	};
}
