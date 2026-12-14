'use client';

import { useRef } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';
import { EASE, Chevron } from '@/components/ui/motion';
import FlowField from '@/components/ui/FlowField';

const NAME = ['Daniyal', 'Zia.'];

function Title({ reduce }) {
  let n = 0;
  return (
    <h1 className="hero-title" aria-label={NAME.join(' ')}>
      {NAME.map((word, w) => (
        <span key={word} className="hero-word" aria-hidden="true">
          {[...word].map((ch) => {
            const i = n++;
            return (
              <motion.span
                key={i}
                className="hero-letter"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: '0.4em', filter: 'blur(14px)' }}
                animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 1.1, ease: EASE, delay: 0.15 + i * 0.045 }}
              >
                {ch}
              </motion.span>
            );
          })}
          {w < NAME.length - 1 && ' '}
        </span>
      ))}
    </h1>
  );
}

export default function Hero() {
  const ref = useRef(null);
  const reduce = useReducedMotion();

  // Content gently recedes as you scroll past the hero.
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 0.88]);
  const opacity = useTransform(scrollYProgress, [0, 0.65], [1, 0]);
  const y = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 140]);

  const fadeIn = (delay) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 24, filter: 'blur(8px)' },
    animate: reduce ? { opacity: 1 } : { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: 1, ease: EASE, delay },
  });

  return (
    <section id="hero" ref={ref} className="hero">
      <div className="hero-aurora" aria-hidden="true">
        <FlowField />
        <div className="hero-fade" />
      </div>

      <motion.div className="hero-inner" style={{ scale, opacity, y }}>
        <Title reduce={reduce} />

        <motion.p className="hero-sub" {...fadeIn(0.6)}>
          <span style={{ whiteSpace: 'nowrap' }}>Junior IT Professional ·</span>{' '}
          <span className="text-gradient-brand" style={{ whiteSpace: 'nowrap' }}>Computer Science Student</span>
        </motion.p>

        <motion.div className="hero-ctas" {...fadeIn(0.8)}>
          <a
            href="#projects"
            className="btn-pill btn-primary"
            onClick={(e) => { e.preventDefault(); document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' }); }}
          >
            View projects
          </a>
          <a
            href="#contact"
            className="link-arrow"
            onClick={(e) => { e.preventDefault(); document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' }); }}
          >
            Get in touch <Chevron />
          </a>
        </motion.div>
      </motion.div>

      <motion.div
        className="hero-cue"
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={reduce ? { opacity: 0.7 } : { opacity: [0, 0.7, 0.7], y: [0, 0, 6] }}
        transition={reduce ? { delay: 1.6 } : { delay: 1.6, duration: 1.6, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </motion.div>
    </section>
  );
}
