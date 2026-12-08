import { useEffect } from 'react';

// How long a row holds still after someone drags it, before it slides again.
const RESUME_AFTER = 2500;
// How far a finger or mouse moves sideways before a press counts as a drag rather than a tap.
const SLOP = 6;

/*
 * A row of cards that slides slowly to the left, round and round, and that people can also drag
 * or swipe by hand. The track holds the cards twice (the second set marked data-copy), so moving
 * it by half its width brings it back to where it started without a visible jump.
 *
 * - It slides while `query` matches (the sizes where the cards form one row), the row is on screen
 *   and nobody is touching, hovering or keyboard-focusing it. With "reduce motion" on it never
 *   slides: the CSS then makes the row scroll sideways and hides the copies (see .moving-row).
 * - A drag moves the row with the finger or mouse, glides on a little after a flick, and the slide
 *   carries on RESUME_AFTER later. Swipes up and down still scroll the page (touch-action: pan-y).
 * - A drag never opens the card it started on; a tap still does.
 * - The slide is a Web Animation of `transform`, so like a CSS animation it runs on the graphics
 *   chip; a drag only moves the animation's clock.
 */
export default function useMovingRow(rowRef, trackRef, { seconds, query }) {
  useEffect(() => {
    const row = rowRef.current;
    const track = trackRef.current;
    if (!row || !track || typeof track.animate !== 'function' || !window.matchMedia) return undefined;

    const sized = window.matchMedia(query);
    const lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const duration = seconds * 1000;
    let animation = null;
    let onScreen = true;
    let hovered = false;
    let focused = false;
    let drag = null;
    let glideFrame = 0;
    let resumeTimer = 0;
    let swallowClick = false;
    let swallowTimer = 0;

    // Slide only while nothing holds the row still.
    const update = () => {
      if (!animation) return;
      const hold = !onScreen || hovered || focused || drag || glideFrame || resumeTimer;
      if (hold) {
        if (animation.playState === 'running') animation.pause();
      } else if (animation.playState !== 'running') {
        animation.play();
      }
    };

    // Moves the cards by `px` (positive: to the right), round the loop.
    const moveBy = (px) => {
      const loop = track.offsetWidth / 2;
      if (!animation || !loop) return;
      const time = (Number(animation.currentTime) || 0) - (px / loop) * duration;
      animation.currentTime = ((time % duration) + duration) % duration;
    };

    const holdThenResume = () => {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        resumeTimer = 0;
        update();
      }, RESUME_AFTER);
      update();
    };

    const stopGlide = () => {
      cancelAnimationFrame(glideFrame);
      glideFrame = 0;
    };

    // After a flick the row keeps going and slows down, like a list scrolled with a finger.
    const glide = (speed) => {
      let velocity = Math.max(-3, Math.min(3, speed)); // px per ms
      if (Math.abs(velocity) < 0.05) {
        holdThenResume();
        return;
      }
      let last = performance.now();
      const frame = (now) => {
        const elapsed = Math.min(40, now - last);
        last = now;
        moveBy(velocity * elapsed);
        velocity *= 0.996 ** elapsed;
        if (Math.abs(velocity) > 0.02) {
          glideFrame = requestAnimationFrame(frame);
        } else {
          glideFrame = 0;
          holdThenResume();
        }
      };
      glideFrame = requestAnimationFrame(frame);
      update();
    };

    const onPointerDown = (event) => {
      if (!animation || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      stopGlide();
      clearTimeout(resumeTimer);
      resumeTimer = 0;
      swallowClick = false;
      drag = {
        id: event.pointerId,
        mouse: event.pointerType === 'mouse',
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        time: event.timeStamp,
        speed: 0,
        moved: false
      };
      update();
    };

    const onPointerMove = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.moved) {
        const sideways = Math.abs(event.clientX - drag.startX);
        if (sideways < SLOP || sideways < Math.abs(event.clientY - drag.startY)) return;
        drag.moved = true;
        row.classList.add('is-dragging');
        // A mouse may leave the row while dragging; a finger is followed anyway.
        if (drag.mouse) row.setPointerCapture?.(event.pointerId);
      }
      const dx = event.clientX - drag.x;
      const elapsed = Math.max(1, event.timeStamp - drag.time);
      moveBy(dx);
      drag.speed = 0.7 * (dx / elapsed) + 0.3 * drag.speed;
      drag.x = event.clientX;
      drag.time = event.timeStamp;
    };

    const onPointerEnd = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const { moved, speed, time } = drag;
      drag = null;
      row.classList.remove('is-dragging');
      if (!moved) {
        update(); // a tap, or the page scrolled instead
        return;
      }
      // The click that follows the release must not open the card the drag started on.
      swallowClick = true;
      clearTimeout(swallowTimer);
      swallowTimer = setTimeout(() => {
        swallowClick = false;
      }, 400);
      const flicked = event.type === 'pointerup' && event.timeStamp - time < 100;
      glide(flicked ? speed : 0);
    };

    const onClick = (event) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    };

    // Links and photos would otherwise start the browser's own drag-and-drop under a mouse.
    const onDragStart = (event) => {
      if (animation) event.preventDefault();
    };

    const onPointerEnter = (event) => {
      if (event.pointerType !== 'mouse') return;
      hovered = true;
      update();
    };
    const onPointerLeave = (event) => {
      if (event.pointerType !== 'mouse') return;
      hovered = false;
      update();
    };

    // Keyboard users: the row holds still while a card has focus, with the whole card in view, lined
    // up where the row starts. When the browser scrolls the row to show a card itself, that scroll
    // becomes a move of the slide instead, so the loop stays seamless.
    const onFocusIn = (event) => {
      if (!event.target.matches?.(':focus-visible')) return;
      focused = true;
      update();
      const card = event.target.getBoundingClientRect();
      const box = row.getBoundingClientRect();
      if (card.left < box.left || card.right > box.right) {
        moveBy(box.left + (parseFloat(getComputedStyle(track).marginLeft) || 0) - card.left);
      }
    };
    const onFocusOut = (event) => {
      if (row.contains(event.relatedTarget)) return;
      focused = false;
      update();
    };
    const onScroll = () => {
      if (!animation || !row.scrollLeft) return;
      moveBy(-row.scrollLeft);
      row.scrollLeft = 0;
    };

    // Sideways swipes on a trackpad move the row too.
    const onWheel = (event) => {
      if (!animation || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      stopGlide();
      moveBy(-event.deltaX * (event.deltaMode === 1 ? 16 : 1));
      holdThenResume();
    };

    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      // Cards that fade in (reveal-on-scroll) appear together with the row, rather than one by one
      // as they slide into view.
      if (animation && entry.intersectionRatio >= 0.15) {
        row.querySelectorAll('.reveal-on-scroll:not(.active)').forEach((card) => card.classList.add('active'));
      }
      update();
    }, { threshold: [0, 0.15], rootMargin: '0px 0px -50px 0px' });

    const setUp = () => {
      const slide = sized.matches && !lessMotion.matches;
      if (slide && !animation) {
        animation = track.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration, iterations: Infinity });
        row.classList.add('is-moving');
        update();
      } else if (!slide && animation) {
        stopGlide();
        clearTimeout(resumeTimer);
        resumeTimer = 0;
        drag = null;
        animation.cancel();
        animation = null;
        row.classList.remove('is-moving', 'is-dragging');
      }
    };

    const listeners = [
      ['pointerdown', onPointerDown],
      ['pointermove', onPointerMove],
      ['pointerup', onPointerEnd],
      ['pointercancel', onPointerEnd],
      ['pointerenter', onPointerEnter],
      ['pointerleave', onPointerLeave],
      ['focusin', onFocusIn],
      ['focusout', onFocusOut],
      ['scroll', onScroll],
      ['dragstart', onDragStart]
    ];
    listeners.forEach(([type, listener]) => row.addEventListener(type, listener));
    row.addEventListener('wheel', onWheel, { passive: false });
    row.addEventListener('click', onClick, true);
    setUp();
    io?.observe(row);
    sized.addEventListener('change', setUp);
    lessMotion.addEventListener('change', setUp);

    return () => {
      sized.removeEventListener('change', setUp);
      lessMotion.removeEventListener('change', setUp);
      io?.disconnect();
      listeners.forEach(([type, listener]) => row.removeEventListener(type, listener));
      row.removeEventListener('wheel', onWheel);
      row.removeEventListener('click', onClick, true);
      stopGlide();
      clearTimeout(resumeTimer);
      clearTimeout(swallowTimer);
      animation?.cancel();
      row.classList.remove('is-moving', 'is-dragging');
    };
  }, [rowRef, trackRef, seconds, query]);
}
