import { createRoot } from 'react-dom/client'
import { motion } from 'motion/react'
import { brand } from '@shared/brand'
import { Elevator } from '@phosphor-icons/react'
createRoot(document.getElementById('root')!).render(<motion.h1 animate={{ opacity: 1 }}><Elevator /> {brand.name}</motion.h1>)
