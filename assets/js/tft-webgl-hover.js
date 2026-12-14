"use strict";

window.TFT_Theme = window.TFT_Theme || {};

window.TFT_Theme.WebGL = {
  activeInstances: new Map(),

  init() {
    // Selectors for elements containing portfolio images and slides
    const targetSelector = ".tft-portfolio__card-media, .d3-img, .Det-v2__item, .cpf-hero__card-photo, .tft-alt-hero__img-wrap, .tft-archives__item .preview, .tft-about-founder__media-wrapper, .cpf-foundation__media-wrap, .cpf-architects__card .photo";
    const targets = document.querySelectorAll(targetSelector);

    targets.forEach(container => {
      // Find the main image inside the container
      const img = container.querySelector(".tft-portfolio__card-img, img:not(.tft-portfolio__card-logo-img):not(.cpf-drawer__close img)");
      if (!img) return;

      // Wrap container in class for relative positioning context if needed
      container.classList.add("tft-webgl-wrapper");

      // Dynamically wrap the image in a container to isolate displacement distortion to the image bounds (leaving card border-radius and overlay text/logos crisp)
      let wrapper = container.querySelector(".tft-img-displacement-wrap");
      if (!wrapper) {
        wrapper = document.createElement("div");
        wrapper.className = "tft-img-displacement-wrap";
        wrapper.style.cssText = "position: relative; width: 100%; height: 100%; overflow: hidden; border-radius: inherit;";
        img.parentNode.insertBefore(wrapper, img);
        wrapper.appendChild(img);
      }

      // Bind mouse hover listeners
      container.addEventListener("mouseenter", (e) => this.handleMouseEnter(container, img, e));
      container.addEventListener("mousemove", (e) => this.handleMouseMove(container, e));
      container.addEventListener("mouseleave", () => this.handleMouseLeave(container, img));
    });

    // Initialize the Master Slider displacement engine
    this.initSlider();
  },

  handleMouseEnter(container, img, event) {
    if (this.activeInstances.has(container)) return;

    // Check location protocol to decide fallback
    const isLocalFile = window.location.protocol === "file:";
    
    // Check WebGL availability
    let glSupported = false;
    try {
      const dummyCanvas = document.createElement("canvas");
      glSupported = !!(window.WebGLRenderingContext && (dummyCanvas.getContext("webgl") || dummyCanvas.getContext("experimental-webgl")));
    } catch (e) {
      glSupported = false;
    }

    const instance = {
      isFallback: isLocalFile || !glSupported,
      container: container,
      img: img,
      filterTarget: container.querySelector(".tft-img-displacement-wrap") || img,
      canvas: null,
      gl: null,
      program: null,
      texture: null,
      animationFrameId: null,
      transition: 0,
      targetTransition: 1,
      time: 0,
      mouseX: 0.5,
      mouseY: 0.5,
      targetMouseX: 0.5,
      targetMouseY: 0.5,
      // Fallback details
      svgFilterId: null,
      svgElement: null,
      currentScale: 0,
      targetScale: 0, // No displacement distortion — clean image hover
    };

    this.activeInstances.set(container, instance);

    if (instance.isFallback) {
      this.initFallback(instance);
    } else {
      this.initWebGL(instance);
    }
  },

  handleMouseMove(container, event) {
    const instance = this.activeInstances.get(container);
    if (!instance) return;

    const rect = container.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;

    instance.targetMouseX = x;
    instance.targetMouseY = y;
  },

  handleMouseLeave(container, img) {
    const instance = this.activeInstances.get(container);
    if (!instance) return;

    instance.targetTransition = 0;
    instance.targetScale = 0;
  },

  /* ============================================================
     WEBGL PATH IMPLEMENTATION
     ============================================================ */
  initWebGL(instance) {
    // 1. Create Canvas
    const canvas = document.createElement("canvas");
    canvas.className = "tft-webgl-canvas";
    instance.container.appendChild(canvas);
    instance.canvas = canvas;

    // Set layout dimensions
    const rect = instance.container.getBoundingClientRect();
    canvas.width = rect.width * (window.devicePixelRatio || 1);
    canvas.height = rect.height * (window.devicePixelRatio || 1);
    canvas.style.width = "100%";
    canvas.style.height = "100%";

    // Get GL Context
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl) {
      // If WebGL fails context creation, revert to fallback
      instance.isFallback = true;
      canvas.remove();
      this.initFallback(instance);
      return;
    }
    instance.gl = gl;

    // 2. Set Up Textures
    const textureImage = new Image();
    textureImage.crossOrigin = "anonymous";
    textureImage.src = instance.img.src;
    
    textureImage.onload = () => {
      if (!this.activeInstances.has(instance.container)) return;

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureImage);
      instance.texture = tex;

      // Initialize program and start loop
      this.setupShaders(instance);
      canvas.classList.add("is-visible");
      instance.container.classList.add("tft-webgl-active");
      
      instance.lastTime = performance.now();
      this.runWebGLRenderLoop(instance);
    };

    textureImage.onerror = () => {
      // In case of load fail (e.g. CORS), fallback
      instance.isFallback = true;
      canvas.remove();
      this.initFallback(instance);
    };
  },

  setupShaders(instance) {
    const gl = instance.gl;

    const vsSource = `
      attribute vec2 a_position;
      varying vec2 v_uv;
      void main() {
        v_uv = a_position * 0.5 + 0.5;
        v_uv.y = 1.0 - v_uv.y;
        gl_Position = vec4(a_position, 0.0, 1.0);
      }
    `;

    const fsSource = `
      precision mediump float;
      varying vec2 v_uv;
      uniform sampler2D u_texture;
      uniform float u_time;
      uniform float u_transition;
      uniform vec2 u_mouse;
      uniform vec2 u_res;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(hash(i + vec2(0.0,0.0)), hash(i + vec2(1.0,0.0)), u.x),
                   mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x), u.y);
      }

      void main() {
        vec2 uv = v_uv;
        vec2 center = vec2(0.5);
        
        // Premium organic hardware-accelerated zoom
        vec2 uvZoom = center + (uv - center) * (1.0 - 0.06 * u_transition);
        
        // Aspect ratio correction
        vec2 mouseCorr = u_mouse;
        vec2 uvCorr = uvZoom;
        float aspect = u_res.x / u_res.y;
        uvCorr.x *= aspect;
        mouseCorr.x *= aspect;
        
        float dist = length(uvCorr - mouseCorr);
        
        // Advanced Organic Liquid Displacement (Noise + Sine)
        float n = noise(uvZoom * 8.0 - u_time * 0.5);
        float ripple = sin(dist * 25.0 - u_time * 4.0 + n * 3.0) * 0.005;
        ripple *= smoothstep(0.6, 0.0, dist) * u_transition;
        
        // Directional UV offset
        vec2 dir = normalize(uvZoom - u_mouse + 0.0001);
        vec2 finalUv = uvZoom + dir * ripple + vec2(n * 0.015 * u_transition);
        finalUv = clamp(finalUv, 0.001, 0.999);
        
        // Premium RGB Split (Chromatic Aberration) based on intensity
        float splitAmount = ripple * 1.5;
        float r = texture2D(u_texture, clamp(finalUv + vec2(splitAmount, 0.0), 0.0, 1.0)).r;
        float g = texture2D(u_texture, finalUv).g;
        float b = texture2D(u_texture, clamp(finalUv - vec2(splitAmount, 0.0), 0.0, 1.0)).b;
        
        gl_FragColor = vec4(r, g, b, 1.0);
      }
    `;

    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSource);
    gl.compileShader(vs);

    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSource);
    gl.compileShader(fs);

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    instance.program = program;

    // Buffer setups
    const vertices = new Float32Array([
      -1, -1,   1, -1,  -1,  1,
      -1,  1,   1, -1,   1,  1
    ]);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

    const posAttr = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(posAttr);
    gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);
  },

  runWebGLRenderLoop(instance) {
    const gl = instance.gl;
    if (!gl) return;

    const render = (now) => {
      if (!this.activeInstances.has(instance.container)) return;

      const dt = (now - instance.lastTime) / 1000;
      instance.lastTime = now;

      // Smooth state LERPing
      instance.transition += (instance.targetTransition - instance.transition) * 0.12;
      instance.mouseX += (instance.targetMouseX - instance.mouseX) * 0.1;
      instance.mouseY += (instance.targetMouseY - instance.mouseY) * 0.1;
      instance.time += dt;

      // Stop & dispose if transitioned out
      if (instance.targetTransition === 0 && instance.transition < 0.005) {
        this.disposeWebGLInstance(instance);
        return;
      }

      // Draw
      gl.viewport(0, 0, instance.canvas.width, instance.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(instance.program);

      // Bind uniforms
      gl.uniform1f(gl.getUniformLocation(instance.program, "u_time"), instance.time);
      gl.uniform1f(gl.getUniformLocation(instance.program, "u_transition"), instance.transition);
      gl.uniform2f(gl.getUniformLocation(instance.program, "u_mouse"), instance.mouseX, instance.mouseY);
      gl.uniform2f(gl.getUniformLocation(instance.program, "u_res"), instance.canvas.width, instance.canvas.height);

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      instance.animationFrameId = requestAnimationFrame(render);
    };

    instance.animationFrameId = requestAnimationFrame(render);
  },

  disposeWebGLInstance(instance) {
    if (instance.animationFrameId) {
      cancelAnimationFrame(instance.animationFrameId);
    }
    
    instance.container.classList.remove("tft-webgl-active");
    
    if (instance.canvas) {
      instance.canvas.classList.remove("is-visible");
      setTimeout(() => {
        if (instance.canvas && instance.canvas.parentNode) {
          instance.canvas.remove();
        }
      }, 400);
    }

    const gl = instance.gl;
    if (gl) {
      if (instance.texture) gl.deleteTexture(instance.texture);
      if (instance.program) gl.deleteProgram(instance.program);
    }

    this.activeInstances.delete(instance.container);
  },

  /* ============================================================
     SVG DISPLACEMENT FALLBACK PATH (CORS & LOCAL ENVIRONMENT SAFE)
     ============================================================ */
  initFallback(instance) {
    // 1. Generate Unique Filter ID
    const filterId = "tft-ripple-filter-" + Math.random().toString(36).substr(2, 9);
    instance.svgFilterId = filterId;

    // 2. Append SVG filter block
    const svgNS = "http://www.w3.org/2000/svg";
    const svgElement = document.createElementNS(svgNS, "svg");
    svgElement.setAttribute("id", filterId + "-svg");
    svgElement.style.cssText = "position: absolute; width: 0; height: 0; overflow: hidden; pointer-events: none;";
    svgElement.innerHTML = `
      <defs>
        <filter id="${filterId}">
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="0" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    `;
    document.body.appendChild(svgElement);
    instance.svgElement = svgElement;

    // 3. Apply Filter styling
    instance.filterTarget.style.filter = `url(#${filterId})`;
    instance.filterTarget.classList.add("tft-svg-displaced");

    // 4. Start Fallback animation
    instance.startTime = performance.now();
    this.runFallbackRenderLoop(instance);
  },

  runFallbackRenderLoop(instance) {
    const render = (now) => {
      if (!this.activeInstances.has(instance.container)) return;

      const elapsed = (now - instance.startTime) / 1000;

      // LERP transition scale
      instance.currentScale += (instance.targetScale - instance.currentScale) * 0.12;

      // Exit checks
      if (instance.targetScale === 0 && instance.currentScale < 0.2) {
        this.disposeFallbackInstance(instance);
        return;
      }

      // Update SVG attributes
      const filter = instance.svgElement.querySelector("filter");
      if (filter) {
        const turbulence = filter.querySelector("feTurbulence");
        const displacement = filter.querySelector("feDisplacementMap");
        
        // Liquid flow animation
        const freqX = 0.015 + Math.sin(elapsed * 2.2) * 0.005;
        const freqY = 0.02 + Math.cos(elapsed * 1.8) * 0.005;
        
        turbulence.setAttribute("baseFrequency", `${freqX} ${freqY}`);
        displacement.setAttribute("scale", instance.currentScale);
      }

      instance.animationFrameId = requestAnimationFrame(render);
    };

    instance.animationFrameId = requestAnimationFrame(render);
  },

  disposeFallbackInstance(instance) {
    if (instance.animationFrameId) {
      cancelAnimationFrame(instance.animationFrameId);
    }

    if (instance.filterTarget) {
      instance.filterTarget.style.filter = "none";
      instance.filterTarget.classList.remove("tft-svg-displaced");
    }

    if (instance.svgElement && instance.svgElement.parentNode) {
      instance.svgElement.remove();
    }

    this.activeInstances.delete(instance.container);
  },

  /* ============================================================
     MASTER SLIDER LIQUID DISPLACEMENT & TRANSITION ENGINE
     ============================================================ */
  initSlider() {
    const slider = document.querySelector(".tft-master-screen");
    if (!slider) return;

    // 1. Create a unique SVG filter for the slider
    const filterId = "tft-slider-liquid-filter";
    let svgElement = document.getElementById(filterId + "-svg");
    if (!svgElement) {
      const svgNS = "http://www.w3.org/2000/svg";
      svgElement = document.createElementNS(svgNS, "svg");
      svgElement.setAttribute("id", filterId + "-svg");
      svgElement.style.cssText = "position: absolute; width: 0; height: 0; overflow: hidden; pointer-events: none;";
      svgElement.innerHTML = `
        <defs>
          <filter id="${filterId}">
            <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="0" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      `;
      document.body.appendChild(svgElement);
    }

    const turbulence = svgElement.querySelector("feTurbulence");
    const displacement = svgElement.querySelector("feDisplacementMap");

    // State variables for animation
    let scaleVal = 0;
    let targetScaleVal = 0;
    let timeVal = 0;
    let hoverActive = false;
    let transitionActive = false;

    // 2. Apply filter style to all scene medias
    const sceneMedias = slider.querySelectorAll(".tft-scene__media");
    sceneMedias.forEach(media => {
      media.style.filter = `url(#${filterId})`;
      media.classList.add("tft-slider-displaced");
    });

    // 3. Hover interaction
    slider.addEventListener("mouseenter", () => {
      hoverActive = true;
      if (!transitionActive) {
        targetScaleVal = 5; // Very subtle liquid hover ripple
      }
    });

    slider.addEventListener("mousemove", (e) => {
      if (!hoverActive) return;
      // We can modulate turbulence frequency slightly based on mouse movement to make it feel reactive!
      const rect = slider.getBoundingClientRect();
      const xRatio = (e.clientX - rect.left) / rect.width;
      const yRatio = (e.clientY - rect.top) / rect.height;
      
      // Update frequency offsets based on mouse position
      const baseFreqX = 0.008 + xRatio * 0.004;
      const baseFreqY = 0.012 + yRatio * 0.004;
      
      if (turbulence && !transitionActive) {
        turbulence.setAttribute("baseFrequency", `${baseFreqX} ${baseFreqY}`);
      }
    });

    slider.addEventListener("mouseleave", () => {
      hoverActive = false;
      if (!transitionActive) {
        targetScaleVal = 0;
      }
    });

    // 4. Slide Transition Trigger
    const triggers = document.querySelectorAll(".tft-archives__item");
    triggers.forEach(trigger => {
      trigger.addEventListener("click", () => {
        // Trigger high-fidelity fluid transition ripple wave
        transitionActive = true;
        targetScaleVal = 40; // Soft transition splash
        scaleVal = 40; // Immediate transition impact
        
        // Decay back to normal hover/rest state
        setTimeout(() => {
          transitionActive = false;
          if (hoverActive) {
            targetScaleVal = 5;
          } else {
            targetScaleVal = 0;
          }
        }, 850);
      });
    });

    // 5. Animation loop for continuous liquid flow
    const renderLoop = (now) => {
      timeVal += 0.015;

      // Smoothly interpolate scale
      scaleVal += (targetScaleVal - scaleVal) * 0.08;

      if (turbulence && displacement) {
        // If not being modified by mousemove, let baseFrequency oscillate naturally
        if (!hoverActive && !transitionActive) {
          const freqX = 0.012 + Math.sin(timeVal * 1.5) * 0.003;
          const freqY = 0.018 + Math.cos(timeVal * 1.2) * 0.003;
          turbulence.setAttribute("baseFrequency", `${freqX} ${freqY}`);
        } else if (transitionActive) {
          // Large, smooth rolling liquid displacement transition
          const freqX = 0.008 + Math.sin(timeVal * 1.5) * 0.002;
          const freqY = 0.012 + Math.cos(timeVal * 1.5) * 0.002;
          turbulence.setAttribute("baseFrequency", `${freqX} ${freqY}`);
        } else {
          // Regular hover oscillation
          const freqX_str = turbulence.getAttribute("baseFrequency");
          const parts = freqX_str ? freqX_str.split(" ") : [];
          const freqX = parseFloat(parts[0]) || 0.012;
          const freqY = parseFloat(parts[1]) || 0.018;
          // Add micro-vibrations
          const perturbX = freqX + Math.sin(timeVal * 2.0) * 0.001;
          const perturbY = freqY + Math.cos(timeVal * 1.8) * 0.001;
          turbulence.setAttribute("baseFrequency", `${perturbX} ${perturbY}`);
        }

        displacement.setAttribute("scale", scaleVal);
      }

      requestAnimationFrame(renderLoop);
    };

    requestAnimationFrame(renderLoop);
  }
};
