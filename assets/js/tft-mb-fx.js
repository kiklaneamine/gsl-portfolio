"use strict";

// Minimal script to ONLY provide 5-6 random effects per slide, without touching ANY scrolling or HTML.
const TFT_MB_FX = {
  init: () => {
    let currentIndex = -1;

    const PRESETS = [
        { texShift: 59, texScale: 0.0215, metaShift: 50, metaScale: 0.0020 },
        { texShift: 100, texScale: 0.0150, metaShift: 80, metaScale: 0.0030 },
        { texShift: 30, texScale: 0.0350, metaShift: 30, metaScale: 0.0015 },
        { texShift: 150, texScale: 0.0250, metaShift: 120, metaScale: 0.0025 },
        { texShift: 10, texScale: 0.0100, metaShift: 10, metaScale: 0.0010 },
        { texShift: 90, texScale: 0.0200, metaShift: 150, metaScale: 0.0020 }
    ];

    const fxLoop = () => {
        if (window.tftSlider && window.tftSlider._handler) {
            const progress = window.tftSlider._handler.progress;
            
            // WebGL allows infinite scrolling, so progress can be negative
            let wrappedProgress = progress % 6; // 6 slides
            if (wrappedProgress < 0) wrappedProgress += 6;
            
            const activeIndex = Math.round(wrappedProgress) % 6;

            if (activeIndex !== currentIndex) {
                currentIndex = activeIndex;

                if (window.tftSlider._images && window.tftSlider._images._material) {
                    const uniforms = window.tftSlider._images._material.uniforms;
                    if (uniforms) {
                        const preset = PRESETS[Math.floor(Math.random() * PRESETS.length)];
                        uniforms.u_textureNoiseShift.value = preset.texShift;
                        uniforms.u_textureNoiseScale.value = preset.texScale;
                        uniforms.u_metaballsNoiseShift.value = preset.metaShift;
                        uniforms.u_metaballsNoiseScale.value = preset.metaScale;
                        window.tftSlider._images._material.needsUpdate = true;
                    }
                }

                // Sync the Premium UI text slides
                const textSlides = document.querySelectorAll('.tft-mb-text-slide');
                if (textSlides.length > 0) {
                    textSlides.forEach((slide, i) => {
                        if (i === activeIndex) {
                            slide.classList.add('is-active');
                        } else {
                            slide.classList.remove('is-active');
                        }
                    });
                }
            }
        }
        requestAnimationFrame(fxLoop);
    };

    fxLoop();
  }
};

document.addEventListener('DOMContentLoaded', TFT_MB_FX.init);
