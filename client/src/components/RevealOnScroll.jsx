import { useEffect } from 'react';

// The fade-in effect of the original design: every element with the class "reveal-on-scroll"
// gets "active" when it scrolls into view. Also watches elements that appear later (after data
// loads) and keeps "active" on elements React re-renders.
const RevealOnScroll = () => {
  useEffect(() => {
    const shown = new WeakSet();
    const show = (element) => {
      shown.add(element);
      element.classList.add('active');
    };

    if (typeof IntersectionObserver === 'undefined') {
      document.querySelectorAll('.reveal-on-scroll').forEach(show);
      return undefined;
    }

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        // Very tall sections can never be 15% visible, so a third of the screen is enough too.
        const enough = entry.intersectionRatio >= 0.15 || entry.intersectionRect.height >= window.innerHeight / 3;
        if (entry.isIntersecting && enough) {
          show(entry.target);
          io.unobserve(entry.target);
        }
      });
    }, { threshold: [0, 0.15, 0.3], rootMargin: '0px 0px -50px 0px' });

    const watch = (node) => {
      if (node.nodeType !== 1) return;
      if (node.classList.contains('reveal-on-scroll') && !shown.has(node)) io.observe(node);
      node.querySelectorAll('.reveal-on-scroll').forEach((el) => {
        if (!shown.has(el)) io.observe(el);
      });
    };

    watch(document.body);
    const mo = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        if (m.type === 'childList') m.addedNodes.forEach(watch);
        else if (shown.has(m.target) && !m.target.classList.contains('active')) m.target.classList.add('active');
        else if (m.target.classList?.contains('reveal-on-scroll') && !shown.has(m.target)) io.observe(m.target);
      });
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, []);

  return null;
};

export default RevealOnScroll;
