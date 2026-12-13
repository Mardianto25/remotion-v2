import React from 'react';
import { AbsoluteFill, Easing } from 'remotion';
import { motion } from 'motion/react';

const enter = {
  hidden: { opacity: 0, y: 54 },
  visible: { opacity: 1, y: 0 }
};

const cardTransition = {
  duration: 0.75,
  ease: [0.22, 1, 0.36, 1]
};

export const MotionShowcase = () => {
  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(145deg, #101827 0%, #24364b 55%, #101827 100%)',
        color: '#fff',
        fontFamily: 'Arial, sans-serif',
        padding: 76,
        justifyContent: 'center'
      }}
    >
      <motion.div
        variants={enter}
        initial="hidden"
        animate="visible"
        transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        style={{ fontSize: 28, color: '#9fb6cc', letterSpacing: 7, fontWeight: 700 }}
      >
        PILIHAN HIDUP
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 70, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ ...cardTransition, delay: 0.25 }}
        style={{ fontSize: 78, lineHeight: 1.05, fontWeight: 900, marginTop: 28 }}
      >
        NGONTRAK
        <span style={{ color: '#f6c66b' }}> VS </span>
        KPR
      </motion.div>

      <div style={{ display: 'flex', gap: 24, marginTop: 76 }}>
        <motion.div
          initial={{ opacity: 0, x: -90, rotate: -3 }}
          animate={{ opacity: 1, x: 0, rotate: 0 }}
          transition={{ ...cardTransition, delay: 0.65 }}
          style={{
            flex: 1,
            minHeight: 500,
            borderRadius: 28,
            padding: 34,
            background: 'linear-gradient(160deg, #315b7b, #1c334b)',
            border: '2px solid rgba(255,255,255,.18)'
          }}
        >
          <div style={{ fontSize: 66 }}>🏠</div>
          <div style={{ fontSize: 42, fontWeight: 800, marginTop: 28 }}>NGONTRAK</div>
          <div style={{ fontSize: 28, lineHeight: 1.45, color: '#d8e6f2', marginTop: 22 }}>
            Lebih fleksibel
            <br />
            Beban awal ringan
            <br />
            Belum punya aset
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 90, rotate: 3 }}
          animate={{ opacity: 1, x: 0, rotate: 0 }}
          transition={{ ...cardTransition, delay: 0.9 }}
          style={{
            flex: 1,
            minHeight: 500,
            borderRadius: 28,
            padding: 34,
            background: 'linear-gradient(160deg, #76502d, #422d25)',
            border: '2px solid rgba(246,198,107,.45)'
          }}
        >
          <div style={{ fontSize: 66 }}>🔑</div>
          <div style={{ fontSize: 42, fontWeight: 800, marginTop: 28 }}>KPR</div>
          <div style={{ fontSize: 28, lineHeight: 1.45, color: '#f7e7d0', marginTop: 22 }}>
            Membangun aset
            <br />
            Cicilan jangka panjang
            <br />
            Perlu dana awal
          </div>
        </motion.div>
      </div>

      <motion.div
        initial={{ opacity: 0, scaleX: 0 }}
        animate={{ opacity: 1, scaleX: 1 }}
        transition={{ duration: 0.8, delay: 1.25 }}
        style={{
          height: 5,
          width: '100%',
          background: 'linear-gradient(90deg, #6da8d3, #f6c66b)',
          marginTop: 64,
          transformOrigin: 'left'
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 25 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 1.45 }}
        style={{ fontSize: 30, color: '#e9edf2', textAlign: 'center', marginTop: 34 }}
      >
        Mana yang paling sesuai dengan kondisi kamu?
      </motion.div>
    </AbsoluteFill>
  );
};
