import { useCallback, useEffect, useRef, useState } from 'react'
import { streamChat } from '../hooks/useApi'
import styles from './ChatPanel.module.css'

const CATEGORIES = [
  { id: 'all',       label: '全部',     icon: '🏠' },
  { id: 'market',    label: '实时行情',  icon: '📈' },
  { id: 'ai',        label: 'AI交易',   icon: '🤖' },
  { id: 'onchain',   label: '链上分析',  icon: '🔗' },
  { id: 'defi',      label: 'DeFi理财', icon: '💰' },
  { id: 'strategy',  label: '交易策略',  icon: '🌊' },
  { id: 'safety',    label: '安全&入门', icon: '🛡️' },
  { id: 'course',    label: 'Web3 PM学习', icon: '📖' },
  { id: 'career',    label: '求职工具',  icon: '💼' },
]

const QUICK_ACTIONS = [
  { cat: 'market', icon: '📈', label: 'BTC/ETH 实时行情', hint: '趋势、支撑阻力、关键价位',
    prompt: '帮我分析一下当前BTC和ETH的行情，给出操作建议和风险评估。' },
  { cat: 'market', icon: '🧠', label: '市场情绪分析', hint: '恐惧贪婪、多空比、资金费率',
    prompt: '分析一下当前的市场情绪指标，包括恐惧贪婪指数、多空比、资金费率，以及对应的交易策略建议。' },
  { cat: 'market', icon: '📰', label: '热点新闻趋势', hint: '全球加密资讯与社区热点',
    prompt: '帮我看看最新的加密新闻和社交媒体上的热点讨论，有什么值得关注的趋势？' },
  { cat: 'market', icon: '🪙', label: 'SOL/BNB 等热门公链行情', hint: 'Solana、BNB、AVAX、SUI 走势',
    prompt: '帮我分析当前主流公链代币的行情走势：1）SOL（Solana生态活跃度、TVL、价格趋势）；2）BNB（BSC生态数据、Launchpool收益）；3）AVAX、SUI、APT等新兴公链代币表现如何？4）哪个公链代币当前最具投资价值？给出配置建议和风险提示。' },
  { cat: 'market', icon: '🌍', label: '宏观经济与加密联动', hint: 'CPI、利率、美元指数影响',
    prompt: '分析当前宏观经济环境对加密市场的影响：1）美联储最新利率决策和未来政策预期；2）CPI/PPI通胀数据的变化趋势；3）美元指数（DXY）与BTC的相关性分析；4）美股（纳斯达克、标普500）与加密市场的联动关系；5）地缘政治事件对市场的潜在冲击；6）哪些宏观指标是加密交易者必须关注的？' },
  { cat: 'market', icon: '📊', label: '资金费率 & 持仓量', hint: '合约市场多空力量分析',
    prompt: '帮我分析当前加密合约市场的关键数据：1）BTC和ETH永续合约的资金费率变化趋势，当前多空力量对比；2）全网合约未平仓量（OI）的变化，是否有异常增减；3）各大交易所的多空比数据对比；4）近期爆仓数据统计（多头爆仓vs空头爆仓）；5）这些数据综合起来反映什么市场信号？是否有过热或过冷的迹象？' },
  { cat: 'market', icon: '🔔', label: '交易量异动监控', hint: '异常成交量、价格突破信号',
    prompt: '帮我监控当前加密市场的异动信号：1）过去24小时哪些币种出现了异常交易量放大（超过日均3倍以上）？2）有没有币种正在突破关键技术位（周线级别支撑/阻力）？3）CEX和DEX的BTC/ETH净流入流出情况；4）稳定币铸造/销毁数据是否有异常；5）这些异动信号综合反映了什么？有哪些短线交易机会？' },

  { cat: 'ai', icon: '⚡', label: 'AI 智能交易执行', hint: '自然语言策略 → 自动执行',
    prompt: '我想用自然语言描述一个交易策略让AI执行：当BTC跌破关键支撑位时分批建仓，每次投入总资金的10%，设置3%止损。请帮我分析这个策略的可行性，回测预期收益，以及需要注意的风险。推荐哪些AI交易平台（如Binance AI Pro、Moss等）适合执行这类策略？' },
  { cat: 'ai', icon: '🤖', label: 'AI 交易平台对比', hint: 'Binance AI Pro vs Moss vs 3Commas',
    prompt: '帮我对比一下目前主流的AI交易平台：Binance AI Pro（$9.99/月，多AI引擎）、Moss（自然语言策略+回测）、3Commas（DCA机器人）、Composer（无代码策略）。从功能、费用、安全性、适合人群等维度分析，我是中等风险偏好的交易者，资金约2万美元，推荐哪个？' },
  { cat: 'ai', icon: '🏗️', label: 'AI Agent 生态', hint: 'Virtuals/ai16z/Eliza框架',
    prompt: '帮我梳理当前AI+Web3 Agent的基础设施生态：1）Virtuals Protocol、ai16z/Eliza框架、GAME框架等平台的区别和优劣；2）AI Agent代币（如VIRTUAL、AI16Z）的投资价值分析；3）普通用户如何参与AI Agent生态获利；4）这个赛道的发展趋势和风险。' },
  { cat: 'ai', icon: '🧪', label: 'AI 量化策略回测', hint: '历史数据验证、收益风险评估',
    prompt: '我想学习AI量化策略回测。请帮我系统讲解：1）回测的基本原理和常用框架（Backtrader、Zipline、Freqtrade）；2）如何获取加密货币历史行情数据（Binance API、CoinGecko）；3）常见量化策略类型（均值回归、动量追踪、网格交易）的回测方法；4）回测中常见的陷阱（过拟合、前视偏差、幸存者偏差）如何避免；5）如何评估回测结果（夏普比率、最大回撤、胜率）；6）从回测到实盘的关键注意事项。' },
  { cat: 'ai', icon: '🎛️', label: 'AI 风控与仓位管理', hint: '智能止损、动态仓位、风险控制',
    prompt: '帮我设计一套AI辅助的交易风控体系：1）凯利公式和最优仓位计算方法；2）动态止损策略（追踪止损、ATR止损、波动率止损）的优劣对比；3）如何利用AI实时监控投资组合风险（VaR、条件VaR）；4）多币种仓位的相关性分析和分散化策略；5）黑天鹅事件的风控预案（闪崩、交易所故障、脱锚）；6）推荐哪些工具可以实现自动化风控（API报警、自动平仓）？' },
  { cat: 'ai', icon: '💬', label: 'AI 情绪分析交易', hint: 'NLP舆情监控、社交信号量化',
    prompt: '帮我了解AI情绪分析在加密交易中的应用：1）如何利用NLP分析X/Twitter、Reddit、Telegram的加密社区情绪；2）情绪指标（看涨/看跌比例、讨论热度、关键词频率）如何量化并转化为交易信号；3）LunarCrush、Santiment、The TIE等情绪分析平台的功能和数据质量对比；4）情绪驱动的交易策略案例和历史表现；5）AI情绪分析的局限性和常见误判场景；6）如何搭建自己的加密情绪监控系统？' },
  { cat: 'ai', icon: '🔄', label: 'AI 套利机器人', hint: '跨所套利、三角套利、资金费率套利',
    prompt: '帮我分析AI套利机器人的原理和实操：1）加密市场主要的套利类型（跨交易所价差套利、三角套利、资金费率套利、DEX-CEX套利）；2）每种套利的利润空间、资金要求和风险分析；3）常用的套利机器人工具（Hummingbot、Cryptohopper、自建Python脚本）；4）MEV机器人（三明治攻击、抢跑）的原理和对散户的影响；5）如何利用闪电贷实现零成本套利；6）套利的滑点、手续费、延迟风险如何控制？给出实操门槛和预期收益评估。' },

  { cat: 'onchain', icon: '🔗', label: '链上数据 & 聪明钱', hint: 'TVL、Gas、巨鲸追踪、MEV',
    prompt: '帮我分析当前链上数据：1）以太坊Gas费和网络拥堵情况；2）DeFi总TVL变化趋势；3）DEX交易量；4）稳定币资金流向。另外，有没有发现聪明钱（巨鲸地址）最近的异常操作？这些数据综合反映了什么市场信号？' },
  { cat: 'onchain', icon: '🐋', label: '巨鲸动向追踪', hint: 'Arkham/Nansen 链上情报',
    prompt: '帮我追踪最近的巨鲸动向：1）有哪些大额BTC/ETH转账到交易所（可能抛售信号）？2）有哪些聪明钱在大量买入的币种？3）DeFi协议中有没有大额资金进出？推荐使用Arkham、Nansen等链上分析工具的最佳实践。' },
  { cat: 'onchain', icon: '⛽', label: 'MEV 与抢跑分析', hint: '三明治攻击、Flashbots、MEV防护',
    prompt: '帮我深入分析MEV（最大可提取价值）生态：1）MEV的主要类型（三明治攻击、抢跑交易、尾随交易、清算套利）及其对普通用户的影响；2）Flashbots、MEV-Boost、Jito（Solana）等MEV防护和分配机制的原理；3）如何检测自己是否遭受了MEV攻击（EigenPhi、Flashbots Protect）；4）使用Private RPC、MEV保护DEX（CoW Swap）等防护措施的对比；5）MEV收益对验证者/质押者的影响；6）MEV赛道值得关注的项目和投资机会。' },
  { cat: 'onchain', icon: '🏔️', label: 'L2 生态数据对比', hint: 'Arbitrum/Optimism/Base/zkSync',
    prompt: '帮我对比分析各大L2网络的链上数据：1）Arbitrum、Optimism、Base、zkSync Era、Linea、Scroll的TVL、日活地址、交易量对比；2）各L2的Gas费水平和用户体验差异；3）跨L2桥接资金流向分析（哪些L2在吸引新资金）；4）各L2上值得关注的原生DeFi协议和新项目；5）空投潜力分析（哪些L2还有未发币的空投机会）；6）L2技术路线对比（Optimistic Rollup vs ZK Rollup的优劣）；7）未来哪个L2最具增长潜力？' },
  { cat: 'onchain', icon: '💵', label: '稳定币流向监控', hint: 'USDT/USDC 铸造销毁、链间迁移',
    prompt: '帮我分析当前稳定币市场的资金流向：1）USDT和USDC近期的铸造和销毁数据，反映了什么市场信号？2）稳定币在各链之间的分布变化（以太坊vs Tron vs BSC vs Solana）；3）稳定币在CEX的净流入流出趋势（资金是在场内还是场外）；4）DAI、FRAX等去中心化稳定币的市值变化和去向；5）稳定币总市值与BTC价格的相关性分析；6）是否有脱锚风险需要关注？' },
  { cat: 'onchain', icon: '🏊', label: 'DEX 流动性深度分析', hint: 'Uniswap/Curve/Jupiter 池子分析',
    prompt: '帮我分析当前DEX的流动性状况：1）主流DEX（Uniswap、Curve、PancakeSwap、Jupiter）的交易量和TVL排名变化；2）大额交易对的流动性深度和滑点分析（哪些池子流动性最好）；3）新兴DEX聚合器（1inch、Paraswap、OKX DEX）的路由效率对比；4）集中流动性（Uniswap V3/V4）vs全范围流动性的收益对比；5）哪些LP池子当前收益最高但风险可控；6）Solana上的DEX生态（Jupiter、Raydium、Orca）发展状况。' },

  { cat: 'defi', icon: '💰', label: 'DeFi 收益策略', hint: '实时APY、流动性挖矿、质押',
    prompt: '我有1万美元想做DeFi收益，风险偏好中等。请基于当前真实收益率数据，帮我制定策略：1）推荐哪些协议和池子（APY、TVL、安全性）；2）如何在Ethereum L2、Solana、Base等链之间分配；3）需要注意哪些风险（无常损失、合约风险）；4）推荐使用Yearn、Beefy等收益聚合器吗？' },
  { cat: 'defi', icon: '🏦', label: '稳定币理财方案', hint: 'USDT/USDC 低风险收益',
    prompt: '我想用稳定币做低风险理财，资金5万USDT。请对比：1）CEX活期/定期（Binance Earn、OKX等）；2）链上借贷协议（Aave、Compound当前利率）；3）RWA协议（Ondo Finance等美债代币化）；4）Delta中性策略。哪种方案风险最低、收益最优？' },
  { cat: 'defi', icon: '🔁', label: 'Restaking & LRT 策略', hint: 'EigenLayer/Symbiotic/LRT收益叠加',
    prompt: '帮我分析Restaking（再质押）赛道的收益机会：1）EigenLayer和Symbiotic的再质押机制和收益来源对比；2）LRT（流动性再质押代币）主要协议对比（ether.fi/Renzo/Puffer/KelpDAO）的安全性和收益率；3）再质押的层层叠加收益计算（ETH质押收益+再质押奖励+积分空投预期）；4）再质押的主要风险（Slashing、智能合约风险、流动性风险）；5）当前参与再质押的最佳策略和操作路径；6）Points/积分系统的价值评估方法。' },
  { cat: 'defi', icon: '🌉', label: '跨链桥收益机会', hint: '跨链资金流动、桥接费用优化',
    prompt: '帮我分析跨链桥的使用策略和收益机会：1）主流跨链桥（Stargate、Across、Orbiter、LayerZero）的安全性、速度、费用对比；2）跨链桥LP提供流动性的收益和风险分析；3）不同链之间资金迁移的最优路径和最低成本方案；4）跨链桥聚合器（LI.FI、Socket）能节省多少费用；5）跨链桥的安全风险回顾（历史被黑事件、选择安全桥的标准）；6）哪些跨链桥可能有空投机会？' },
  { cat: 'defi', icon: '🏛️', label: 'RWA 美债链上理财', hint: 'Ondo/MakerDAO/Ethena 美债代币化',
    prompt: '帮我深入分析RWA美债理财方案：1）链上美债代币化产品对比（Ondo USDY、MakerDAO sDAI、Mountain Protocol USDM、Ethena USDe）的收益率、安全机制和合规情况；2）链上美债vs传统美债ETF vs CEX理财的优劣对比；3）各协议的底层资产透明度和审计情况；4）收益的可持续性分析（美联储降息周期的影响）；5）参与RWA理财的操作流程和最低门槛；6）税务和合规方面需要注意什么？' },
  { cat: 'defi', icon: '📐', label: 'DeFi 组合策略', hint: '多协议组合、杠杆挖矿、循环借贷',
    prompt: '帮我设计一个DeFi高阶组合策略：1）循环借贷策略（在Aave存入ETH→借USDC→再买ETH）的收益计算和清算风险；2）杠杆挖矿（Alpaca Finance、Gearbox）的原理、收益放大和风险分析；3）通过DeFi可组合性实现的多层收益叠加方案（如：ETH→stETH→wstETH→Aave供给→借稳定币→再投入）；4）如何用DeFiLlama、Zapper、DeBank监控和管理多链DeFi仓位；5）Gas费优化和操作时机建议；6）这些复杂策略适合什么级别的用户？' },

  { cat: 'strategy', icon: '🌊', label: '合约交易策略', hint: '多空方向、杠杆、止盈止损',
    prompt: '基于当前BTC的行情数据和市场情绪，帮我制定一个合约交易策略，包括方向判断、建议杠杆倍数、入场点位、止盈止损位置。' },
  { cat: 'strategy', icon: '🔥', label: '山寨币 & 叙事轮动', hint: 'AI/RWA/Meme板块分析',
    prompt: '分析当前加密市场的板块轮动：1）AI板块（FET、RENDER等）、RWA板块（ONDO等）、Meme板块（DOGE、PEPE等）各自表现如何？2）哪个叙事处于早期值得布局？3）山寨币季节是否到来？4）推荐的配置策略。' },
  { cat: 'strategy', icon: '🎯', label: '预测市场套利', hint: 'Polymarket 错误定价 & AI预测',
    prompt: '帮我分析预测市场的投资机会：1）Polymarket上当前有哪些热门事件和定价偏差？2）AI如何帮助发现错误定价进行套利？3）预测市场的风险和收益特征是什么？4）推荐PolyOracle、Apex等AI预测工具的使用策略。' },
  { cat: 'strategy', icon: '👥', label: '社交交易 & 跟单', hint: 'KOL跟单、社区信号、情绪交易',
    prompt: '帮我分析社交交易和跟单策略：1）X/Twitter上哪些加密KOL的交易信号比较靠谱？2）如何利用社交媒体情绪指标辅助交易决策？3）跟单交易的风险和注意事项；4）推荐哪些社交交易平台（如AIXBT、Griffain等）？' },
  { cat: 'strategy', icon: '📏', label: '网格交易策略', hint: '震荡行情利器、参数优化',
    prompt: '帮我设计一套网格交易策略：1）网格交易的核心原理和适用场景（震荡行情vs趋势行情）；2）关键参数设置方法（网格上下边界、格数、每格投入金额）的优化逻辑；3）等差网格vs等比网格的收益差异分析；4）BTC和主流币的网格策略历史回测表现；5）推荐的网格交易工具（Binance网格机器人、Pionex、3Commas）对比；6）网格交易的风险（单边下跌、资金利用率低）如何应对；7）给我一个当前BTC行情下的具体网格参数建议。' },
  { cat: 'strategy', icon: '📅', label: 'DCA 定投策略', hint: '长期定投、智能定投、组合配置',
    prompt: '帮我制定一个加密货币定投（DCA）策略：1）传统定投vs智能定投（价格低多买、价格高少买）的收益对比；2）BTC、ETH定投的历史回测数据（不同周期、不同定投日）；3）推荐的定投组合配置比例（BTC/ETH/山寨/稳定币）；4）定投频率（日/周/月）对收益的影响分析；5）何时应该暂停或加大定投（结合市场周期）；6）定投止盈策略（目标收益率、阶梯止盈、永不止盈各自适合什么人）；7）推荐的自动定投工具和平台。' },
  { cat: 'strategy', icon: '📉', label: '期权策略入门', hint: 'Deribit/Call/Put/组合期权',
    prompt: '帮我了解加密货币期权交易策略：1）期权基础概念（Call/Put、行权价、到期日、期权费、Greeks）通俗讲解；2）主流加密期权平台对比（Deribit、OKX、Binance、Aevo）；3）看涨/看跌策略的适用场景和收益曲线；4）常用组合策略（Bull Call Spread、Protective Put、Covered Call、Straddle、Strangle）的原理和实操；5）利用期权进行套保（Hedging）的方法；6）当前BTC期权市场的隐含波动率和大额持仓分析；7）新手入门期权交易的建议和常见误区。' },
  { cat: 'strategy', icon: '🔀', label: '跨市场套利策略', hint: '跨所价差、期现套利、跨链套利',
    prompt: '帮我系统分析加密市场的套利策略：1）跨交易所现货价差套利的原理和实操流程（如何发现价差、资金预存、自动化执行）；2）期现套利（现货+做空永续合约赚资金费率）的收益计算和风险分析；3）跨链套利（同一代币在不同链的DEX价差）的机会和技术门槛；4）稳定币套利（USDT vs USDC vs DAI 的细微价差）；5）各类套利策略的资金需求、预期年化收益和风险对比；6）推荐的套利工具和自动化方案。' },

  { cat: 'safety', icon: '🛡️', label: '安全风控 & 审计', hint: '合约审计、钓鱼防护、资产保护',
    prompt: '帮我做一个Web3安全检查清单：1）如何判断一个DeFi协议是否安全（审计报告、TVL、团队背景）；2）如何防范钓鱼攻击和恶意授权；3）推荐哪些安全工具（Revoke.cash、GoPlus等）；4）冷钱包vs热钱包的最佳实践；5）当前有哪些需要警惕的安全风险？' },
  { cat: 'safety', icon: '🎓', label: '新手完整入门', hint: '从零开始的Web3投资指南',
    prompt: '我是完全的加密货币新手，有5000美元想入场。请给我一个完整的入门指南：1）推荐的币种配置比例；2）用什么交易所和钱包；3）需要了解的基础概念（Gas、DeFi、NFT等）；4）当前是不是好的入场时机；5）最重要的安全注意事项；6）推荐的学习资源。' },
  { cat: 'safety', icon: '🔑', label: '钱包授权管理', hint: 'Revoke授权、Token Approval清理',
    prompt: '帮我做一次钱包安全清理：1）如何检查我的钱包当前有哪些合约授权（无限授权的风险有多大）；2）Revoke.cash、Etherscan Token Approval Checker、DeBank的授权检查功能对比和使用教程；3）哪些类型的授权最危险（无限额度、可升级合约、未知协议）；4）清理授权的操作流程和Gas费用估算；5）日常使用DeFi如何养成安全授权习惯（限额授权、用完即撤）；6）如果钱包已被盗或授权被滥用，紧急处理流程是什么？' },
  { cat: 'safety', icon: '📄', label: '合约审计报告解读', hint: '如何判断审计质量、常见漏洞类型',
    prompt: '帮我学习如何解读智能合约审计报告：1）主流审计公司排名和可信度评估（CertiK、Trail of Bits、OpenZeppelin、Consensys Diligence、PeckShield）；2）审计报告的关键部分解读（严重程度分级、发现的漏洞类型、修复状态）；3）常见智能合约漏洞类型详解（重入攻击、闪电贷攻击、预言机操纵、逻辑错误、权限漏洞）；4）"已审计"不等于"安全"——如何判断审计的真实质量；5）如何在Etherscan上自己做初步合约安全检查；6）2024-2025年重大安全事件回顾和教训。' },
  { cat: 'safety', icon: '🏦', label: '交易所安全评估', hint: '储备证明、监管合规、风控机制',
    prompt: '帮我评估当前主流交易所的安全性：1）各大CEX（Binance、OKX、Coinbase、Bybit、Bitget）的储备证明（Proof of Reserves）数据和可信度；2）交易所的监管合规情况（持牌地区、合规等级）；3）交易所安全事件历史（被黑、跑路、冻卡）；4）用户资金保护机制（SAFU基金、保险、冷热钱包比例）；5）如何分散交易所风险（多交易所存放策略）；6）DEX vs CEX在安全性方面的取舍；7）哪些信号暗示交易所可能出问题（提币延迟、异常规则变更等）？' },
  { cat: 'safety', icon: '📋', label: '加密税务与合规', hint: '各国税法、申报工具、合规建议',
    prompt: '帮我了解加密货币的税务和合规问题：1）主要国家/地区（美国、中国大陆、香港、新加坡、日本、迪拜）的加密货币税务政策对比；2）哪些加密操作需要纳税（交易、空投、质押收益、DeFi收益、NFT交易）；3）如何计算加密资产的资本利得税（FIFO、LIFO、加权平均法）；4）推荐的加密税务计算工具（Koinly、CoinTracker、TokenTax）；5）如何合法节税（税损收割、迁居低税地区）；6）合规KYC/AML的最新要求和对用户的影响。' },

  { cat: 'course', icon: '🧭', label: 'PM 入门：行业认知', hint: '产品经理视角看 Web3 全景',
    prompt: '我想转行做 Web3 产品经理，请从 PM 视角帮我系统建立行业认知：1）Web3 产品经理和 Web2 产品经理的核心区别（去中心化产品思维、代币经济设计、社区驱动增长）；2）Web3 主要赛道全景图（DeFi/NFT/GameFi/SocialFi/Infra/L2/AI+Crypto），每个赛道的核心产品形态和 PM 关注点；3）Web3 产品经理的能力模型（链上数据分析、Tokenomics设计、智能合约理解、社区运营）；4）从 Web2 到 Web3 的认知转变要点（用户主权、可组合性、无许可创新、代币激励）；5）推荐的入行路径和学习资源清单；6）当前 Web3 PM 的薪资水平和市场需求分析。请给出结构化的学习规划建议。' },
  { cat: 'course', icon: '📐', label: 'PM 核心：Tokenomics 设计', hint: '代币经济模型设计方法论',
    prompt: '作为 Web3 产品经理，Tokenomics（代币经济学）设计是核心技能。请系统教我：1）Tokenomics 设计的核心框架（供给/需求/分配/治理/激励）；2）代币分配模型设计（团队/投资人/社区/生态基金的比例和 Cliff+Vesting 设计）；3）通胀 vs 通缩模型的选择逻辑（BTC减半、ETH燃烧、Ve模型）；4）Utility Token vs Governance Token 的设计取舍；5）飞轮效应设计（如何让代币机制驱动产品增长）；6）经典案例拆解（Uniswap UNI、Curve CRV、Lido LDO 的 Tokenomics 优劣）；7）Tokenomics 设计的常见陷阱（死亡螺旋、抛压集中、治理攻击）。请给出可实操的设计模板。' },
  { cat: 'course', icon: '🔗', label: 'PM 必修：智能合约产品化', hint: '不写代码也能理解合约逻辑',
    prompt: '作为 Web3 PM，我不需要写 Solidity 但必须理解智能合约。请帮我建立产品化视角的合约知识：1）PM 需要掌握的合约概念（状态变量、函数可见性、事件、权限控制、可升级性）；2）如何阅读和理解合约代码（Etherscan 读合约实操指南）；3）ERC 标准作为产品标准的理解（ERC-20/721/1155/4337/6551 各自解决什么产品问题）；4）合约安全问题对产品的影响（重入攻击、预言机操纵如何转化为产品风险）；5）如何撰写清晰的合约需求文档（给开发团队的 PRD 应包含什么）；6）Gas 优化与用户体验的平衡策略；7）账户抽象（ERC-4337）如何改变产品设计范式。结合实际产品案例讲解。' },
  { cat: 'course', icon: '🎯', label: 'PM 实战：产品需求文档', hint: 'Web3 PRD 写作方法与模板',
    prompt: '帮我掌握 Web3 产品经理的 PRD 写作方法：1）Web3 PRD 与 Web2 PRD 的区别（需要额外包含 Tokenomics、合约需求、链上逻辑、Gas预估）；2）一份完整 Web3 PRD 的结构模板（产品概述→用户故事→合约交互流程→前端交互→Tokenomics设计→安全考量→上线计划）；3）如何描述链上交互流程（用户→前端→合约→链上状态变化的全链路）；4）如何为开发团队清晰定义合约接口需求；5）多链部署的产品方案如何撰写；6）请用一个实际案例（如设计一个简单的 Staking 产品）演示完整 PRD；7）PRD 评审时常被挑战的问题和应对技巧。' },
  { cat: 'course', icon: '📊', label: 'PM 数据：链上数据分析', hint: 'Dune/Nansen/DefiLlama 产品分析',
    prompt: '作为 Web3 PM，链上数据分析是核心竞争力。请教我：1）PM 必须关注的链上数据指标（DAU/MAU、TVL、交易量、Gas消耗、合约调用次数、留存率）；2）Dune Analytics 入门到进阶（写 SQL 查询链上数据、创建产品数据看板）；3）Nansen 和 Arkham 的产品分析用法（聪明钱追踪、用户画像、资金流向）；4）DefiLlama 作为竞品分析工具（TVL对比、收益率对比、协议排名）；5）如何用链上数据验证产品假设（PMF验证、功能效果评估）；6）从 Token Terminal 分析协议收入和估值；7）如何建立自己的 Web3 产品数据分析体系。请给出实操案例和工具使用教程。' },
  { cat: 'course', icon: '🚀', label: 'PM 增长：Web3 产品增长', hint: '空投、积分、社区驱动增长策略',
    prompt: '帮我掌握 Web3 产品的增长方法论：1）Web3 特有的增长手段（空投激励、积分系统、推荐奖励、Quest平台、社区驱动）；2）空投策略设计（如何设计防女巫、精准激励真实用户的空投方案，案例：Optimism/Arbitrum/Blur）；3）积分/Points 系统设计方法论（积分发放规则、权重设计、预期管理，案例：EigenLayer/Blast）；4）社区冷启动策略（Discord/Telegram社区搭建、Ambassador计划、KOL合作）；5）Web3 产品的留存设计（代币锁仓、社交绑定、渐进式解锁）；6）增长数据指标体系（链上 vs 链下数据结合）；7）经典失败案例分析（为什么有些项目空投后用户流失）。给出可直接套用的增长方案模板。' },
  { cat: 'course', icon: '🏗️', label: 'PM 设计：DeFi 产品设计', hint: 'DEX/借贷/收益产品设计逻辑',
    prompt: '帮我深入理解 DeFi 产品的设计逻辑（PM 视角）：1）DEX 产品设计要点（AMM vs 订单簿、滑点控制、路由聚合、LP激励设计，对比Uniswap/Curve/Jupiter）；2）借贷产品设计（利率模型、清算机制、风险参数设置，对比Aave/Compound/Morpho）；3）收益聚合产品设计（策略组合、自动复投、风险分级，对比Yearn/Beefy/Pendle）；4）稳定币产品设计（超额抵押/算法稳定/RWA背书的取舍，对比MakerDAO/Ethena/USDC）；5）DeFi 产品的 UX 设计原则（复杂金融逻辑如何简化为用户友好界面）；6）DeFi 产品的风控设计（预言机选择、审计流程、紧急暂停机制）。' },
  { cat: 'course', icon: '🎮', label: 'PM 设计：GameFi & SocialFi', hint: '游戏经济/社交产品设计方法',
    prompt: '帮我掌握 GameFi 和 SocialFi 的产品设计方法论：1）GameFi 产品经济循环设计（Earn机制、消耗机制、如何避免死亡螺旋，案例：Axie Infinity的教训和StepN的迭代）；2）GameFi 产品的双代币模型设计（治理代币+实用代币的配合逻辑）；3）全链游戏（Fully On-chain Game）的产品特点和设计约束；4）SocialFi 产品设计要点（去中心化身份DID、内容所有权、社交图谱、创作者经济，对比Farcaster/Lens/friend.tech）；5）Web3社交产品的冷启动困境和破解策略；6）SocialFi 的Tokenomics设计（如何让社交行为产生可持续的经济价值）；7）这两个赛道当前的产品机会和PM入场建议。' },
  { cat: 'course', icon: '⚖️', label: 'PM 进阶：DAO 治理设计', hint: '提案机制、投票模型、社区治理',
    prompt: '帮我理解 DAO 治理的产品设计（PM必修）：1）DAO 治理的核心机制（提案→讨论→投票→执行的全流程设计）；2）投票模型对比（1Token1Vote/二次投票/委托投票/Conviction Voting/Rage Quit的优劣）；3）治理攻击的防范设计（闪电贷治理攻击、投票购买、时间锁设计）；4）治理工具栈（Snapshot/Tally/Aragon/Colony）的选型和集成；5）Treasury管理的产品设计（多签金库、预算流程、Grants计划）；6）子DAO和委员会制度的设计方法；7）经典DAO治理案例分析（MakerDAO/Uniswap/Optimism Collective的治理演进和教训）。如何将治理设计融入产品路线图？' },
  { cat: 'course', icon: '🛡️', label: 'PM 安全：产品安全设计', hint: '安全审计、风控框架、应急预案',
    prompt: '作为 Web3 PM，安全是产品的生命线。请教我：1）Web3 产品安全的全景框架（合约安全/前端安全/运维安全/社会工程）；2）产品经理如何推动安全流程（代码审计排期、Bug Bounty计划、安全审查Checklist）；3）审计公司的选择和合作流程（如何写审计需求、如何评估审计质量、审计费用预估）；4）产品层面的风控设计（交易限额、时间锁、紧急暂停机制、可升级合约的治理）；5）安全事件应急预案模板（发现漏洞→暂停合约→评估损失→沟通用户→修复部署的SOP）；6）2024-2025重大安全事件的产品教训；7）如何建立产品安全文化（安全意识培训、安全评审会议制度）。' },
  { cat: 'course', icon: '🌍', label: 'PM 合规：全球监管框架', hint: 'MiCA/SEC/香港牌照/合规产品设计',
    prompt: '帮我了解 Web3 PM 必须掌握的全球监管知识：1）全球主要监管框架对比（欧盟MiCA、美国SEC/CFTC、香港SFC、新加坡MAS、日本FSA、迪拜VARA）；2）不同监管框架对产品设计的影响（KYC要求、地域限制、代币分类、信息披露）；3）如何设计合规的代币发行方案（Utility Token vs Security Token的界定标准）；4）DeFi产品的合规设计策略（前端合规、协议去中心化、治理代币的监管定位）；5）隐私合规（GDPR/链上数据隐私/零知识证明的应用）；6）合规如何融入产品路线图（不同市场的上线策略、法律意见书的获取）；7）Web3合规领域的产品机会（合规工具、链上KYC、RegTech）。' },
  { cat: 'course', icon: '💼', label: 'PM 求职：面试与作品集', hint: 'Web3 PM简历/作品集/面试准备',
    prompt: '帮我准备 Web3 产品经理的求职：1）Web3 PM 的招聘市场分析（哪些公司在招、薪资范围、远程 vs 本地）；2）简历优化（如何将 Web2 经历包装为 Web3 相关能力，关键词优化）；3）作品集准备（Web3 PM 面试需要展示什么？产品分析报告/Tokenomics设计方案/竞品分析模板）；4）面试高频问题和参考答案（产品设计题："设计一个DEX"；行业认知题："L2赛道分析"；数据分析题："如何衡量DeFi产品PMF"）；5）面试中如何展示链上数据分析能力（现场Dune查询/产品数据解读）；6）Web3求职渠道全攻略（Crypto Jobs List/Web3 Career/Twitter招聘/DAO贡献转正）；7）拿到Offer后的谈判策略（代币激励部分的评估方法）。给出具体的2周准备计划。' },

  { cat: 'career', icon: '📋', label: '招聘JD深度分析', hint: '拆解岗位要求、匹配度评估、准备建议',
    prompt: '我需要你帮我深度分析一个Web3行业的招聘JD。请按以下框架逐步拆解：\n\n1）**岗位核心画像**：这个岗位的本质是什么？公司招这个人要解决什么问题？\n2）**硬性要求 vs 加分项**：把JD中的要求分为"必须满足"和"有则加分"两类，标注优先级\n3）**隐藏要求解读**：JD没写但实际面试一定会考察的能力（根据岗位类型推断）\n4）**技能匹配度评估**：我会告诉你我的背景，请给出匹配度打分（0-100）和差距分析\n5）**针对性准备方案**：针对每个要求给出具体的准备建议和话术\n6）**面试可能问到的问题**：根据JD推断5-8个高概率面试题\n7）**薪资范围预估**：根据岗位级别、公司阶段、市场行情给出合理薪资区间\n\n请先问我：要分析的JD内容是什么？我的个人背景是什么？' },
  { cat: 'career', icon: '💰', label: 'Offer深度分析', hint: '薪资拆解、代币估值、谈判策略',
    prompt: '我收到了一个Web3公司的Offer，需要你帮我做深度分析和决策建议。请按以下维度逐步分析：\n\n1）**薪资结构拆解**：基本工资、代币/期权、签字费、绩效奖金各占比多少？总包是否合理？\n2）**代币/期权估值**：代币当前价格、解锁时间表（cliff+vesting）、历史波动率，计算乐观/中性/悲观三种场景下的实际价值\n3）**隐性福利评估**：远程工作、设备补贴、会议预算、学习基金等非现金福利的实际价值\n4）**市场对标**：同级别岗位在其他Web3公司的薪资水平对比\n5）**风险评估**：公司融资阶段、跑道（runway）、团队稳定性、赛道前景\n6）**谈判策略**：哪些条款有谈判空间？具体话术怎么说？底线在哪？\n7）**决策建议**：综合评分和最终建议（接受/谈判/拒绝）\n\n请先问我：Offer的具体内容是什么？我目前的薪资水平和其他选择是什么？' },
  { cat: 'career', icon: '🎙️', label: '模拟面试（技术岗）', hint: '智能合约/链上数据/系统设计实战模拟',
    prompt: '请你扮演一位资深的Web3技术面试官，对我进行一场完整的模拟面试。规则如下：\n\n**面试流程**：\n- 第1轮：自我介绍（2分钟）→ 你给出点评和改进建议\n- 第2轮：技术基础（区块链原理、共识机制、EVM、Solidity）→ 逐题提问，我回答后你打分并给出参考答案\n- 第3轮：项目深挖（针对我的项目经历追问细节）→ 模拟STAR法则追问\n- 第4轮：系统设计（设计一个DEX/借贷协议/NFT市场）→ 引导式提问\n- 第5轮：行业认知（对当前市场趋势、热门赛道的看法）→ 开放式讨论\n\n**评分标准**：每个环节满分10分，最后给出总评和改进建议\n\n请先问我：你面试的是什么岗位？什么级别？有哪些项目经历？然后开始第1轮。每次只问一个问题，等我回答后再继续。' },
  { cat: 'career', icon: '🎤', label: '模拟面试（产品/运营岗）', hint: '产品设计/增长策略/社区运营实战模拟',
    prompt: '请你扮演一位Web3公司的产品VP或运营总监，对我进行一场完整的模拟面试。规则如下：\n\n**面试流程**：\n- 第1轮：自我介绍 → 点评你的表达逻辑和亮点提炼能力\n- 第2轮：行业认知（Web3产品与Web2的核心差异、当前赛道分析）→ 逐题深挖\n- 第3轮：产品/运营案例（分析一个Web3产品的增长策略或社区运营方案）→ 追问细节和数据\n- 第4轮：实战题（给你一个场景：设计一个NFT项目的冷启动方案/DEX的用户增长策略/DAO的治理框架）→ 现场出方案\n- 第5轮：反问环节 → 评估你提问的质量和深度\n\n**评分标准**：行业理解力、逻辑思维、方案落地性、沟通表达，各10分\n\n请先问我：你面试的具体岗位是什么？之前的工作经历？然后开始第1轮，每次只问一个问题。' },
  { cat: 'career', icon: '📝', label: '简历优化（Web3方向）', hint: 'Web3简历重写、亮点提炼、ATS优化',
    prompt: '我需要你帮我优化简历，让它更适合Web3行业的求职。请按以下步骤进行：\n\n1）**现状诊断**：我会发给你我的简历内容，请先指出3-5个最大的问题\n2）**Web3关键词注入**：根据目标岗位，补充行业关键词（DeFi/NFT/DAO/链上数据等），提升ATS通过率\n3）**经历重写**：用STAR法则重写每段工作经历，突出量化成果和Web3相关性\n4）**项目包装**：即使是Web2经历，也帮我找到与Web3的连接点并重新包装\n5）**技能矩阵**：根据目标岗位生成技能标签云，区分核心技能和辅助技能\n6）**一页纸优化**：精简到一页，确保每一行都有信息密度\n7）**不同版本**：针对不同类型的岗位（产品/运营/研究），给出简历侧重点调整建议\n\n请先问我：你的目标岗位是什么？请把现有简历内容发给我。' },
  { cat: 'career', icon: '🌐', label: 'Web3 个人品牌建设', hint: 'X/推特运营、内容输出、行业影响力',
    prompt: '帮我制定一个Web3行业的个人品牌建设计划：\n\n1）**定位策略**：如何找到自己在Web3领域的差异化定位（技术向/投研向/产品向/教育向）？\n2）**X/Twitter运营**：发什么类型的内容最容易涨粉（线程Thread、数据分析、项目测评、教程）？发帖频率和最佳时间？\n3）**内容输出体系**：如何建立"输入→加工→输出"的内容生产流程（Mirror文章、Substack Newsletter、YouTube视频）？\n4）**社区参与**：如何通过参与Discord/Telegram社区、DAO治理、Hackathon提升行业visibility？\n5）**链上声誉**：如何构建链上简历（POAP、Gitcoin Passport、Galxe OAT、链上贡献记录）？\n6）**变现路径**：个人品牌如何转化为求职机会、咨询收入、KOL合作？\n\n请先问我：你目前的背景和主要想在哪个方向建立影响力？' },
  { cat: 'career', icon: '🏠', label: 'Web3 远程工作指南', hint: '自由职业、全球远程、数字游民',
    prompt: '帮我了解Web3行业的远程工作和自由职业机会：\n\n1）**远程岗位类型**：Web3行业哪些岗位最容易找到全远程机会（开发/设计/社区/内容/研究）？\n2）**自由职业平台**：Web3专属的自由职业平台和Bounty平台（Gitcoin、Dework、Layer3、Superteam）的使用攻略\n3）**接单技巧**：如何定价、如何写proposal、如何建立长期客户关系？\n4）**合同与支付**：加密货币支付的法律注意事项、发票、合同模板\n5）**DAO贡献者路径**：如何从DAO贡献者起步，逐步获得稳定收入（贡献→角色→薪酬）\n6）**数字游民生活**：适合Web3远程工作者的低税城市和社区（里斯本、清迈、迪拜、巴厘岛）\n7）**工具栈**：远程协作必备工具（Notion、Discord、Coordinape、Utopia）' },
  { cat: 'career', icon: '🏛️', label: 'DAO 贡献者成长路径', hint: 'DAO治理、贡献激励、去中心化工作',
    prompt: '帮我规划一条DAO贡献者的成长路径：\n\n1）**DAO基础**：DAO的组织形式、治理机制、贡献激励模型是如何运作的？\n2）**入门选择**：当前最活跃且对新人友好的DAO推荐（BanklessDAO、GitcoinDAO、OptimismCollective、ArbitrumDAO）\n3）**贡献类型**：不同技能的人在DAO中可以做什么（写作/翻译/开发/设计/治理/社区管理）？\n4）**从0到1**：新人如何加入DAO、参与第一个任务、获得第一笔贡献奖励的完整流程\n5）**成长路径**：从普通贡献者→核心贡献者→治理委员会成员的晋升逻辑\n6）**收入预期**：DAO贡献者的真实收入水平（代币激励、Bounty、固定薪酬）\n7）**DAO治理参与**：如何写提案、投票策略、委托治理的实操指南' },
]

let msgId = 0
function nextId() {
  msgId += 1
  return `m-${msgId}`
}

/** 行内：**加粗**、`代码`、🟢🟡🔴 */
function parseInline(text, keyPrefix) {
  if (!text) return null
  const out = []
  let k = 0
  const key = () => `${keyPrefix}-${k++}`

  const pushEmojiText = (chunk) => {
    if (!chunk) return
    const parts = chunk.split(/(🟢|🟡|🔴)/g)
    for (const part of parts) {
      if (part === '🟢')
        out.push(
          <span key={key()} className={styles.emojiGreen}>
            🟢
          </span>,
        )
      else if (part === '🟡')
        out.push(
          <span key={key()} className={styles.emojiYellow}>
            🟡
          </span>,
        )
      else if (part === '🔴')
        out.push(
          <span key={key()} className={styles.emojiRed}>
            🔴
          </span>,
        )
      else if (part) out.push(<span key={key()}>{part}</span>)
    }
  }

  const pushBoldSegment = (segment) => {
    if (!segment) return
    const boldParts = segment.split(/(\*\*[^*]+\*\*)/g)
    for (const p of boldParts) {
      if (p.startsWith('**') && p.endsWith('**') && p.length >= 4)
        out.push(<strong key={key()}>{p.slice(2, -2)}</strong>)
      else pushEmojiText(p)
    }
  }

  const tickParts = text.split(/(`[^`]+`)/g)
  for (const part of tickParts) {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2)
      out.push(<code key={key()}>{part.slice(1, -1)}</code>)
    else pushBoldSegment(part)
  }
  return out
}

function renderMarkdown(content) {
  if (!content) return null
  const lines = content.split('\n')
  const blocks = []
  let i = 0
  let inFence = false
  const fenceBuf = []

  const flushParagraph = (buf) => {
    const t = buf.join('\n').trim()
    if (t) blocks.push({ type: 'p', text: t })
  }

  let paraBuf = []
  let listBuf = null /** { ordered: boolean, items: string[] } */

  const flushList = () => {
    if (listBuf && listBuf.items.length) {
      if (paraBuf.length) {
        flushParagraph(paraBuf)
        paraBuf = []
      }
      blocks.push({ type: 'list', ordered: listBuf.ordered, items: [...listBuf.items] })
      listBuf = null
    }
  }

  const pushListLine = (ordered, itemText) => {
    if (!listBuf || listBuf.ordered !== ordered) {
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      listBuf = { ordered, items: [] }
    }
    listBuf.items.push(itemText)
  }

  while (i < lines.length) {
    const raw = lines[i]
    const line = raw
    const fenceOpen = /^```(\w*)\s*$/.exec(line)

    if (fenceOpen) {
      if (!inFence) {
        flushList()
        flushParagraph(paraBuf)
        paraBuf = []
        inFence = true
        fenceBuf.length = 0
        i += 1
        continue
      }
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      blocks.push({ type: 'code', content: fenceBuf.join('\n') })
      fenceBuf.length = 0
      inFence = false
      i += 1
      continue
    }

    if (inFence) {
      fenceBuf.push(line)
      i += 1
      continue
    }

    if (line.trim() === '') {
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      i += 1
      continue
    }

    if (line.startsWith('### ')) {
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      blocks.push({ type: 'h3', text: line.slice(4) })
      i += 1
      continue
    }
    if (line.startsWith('## ')) {
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      blocks.push({ type: 'h2', text: line.slice(3) })
      i += 1
      continue
    }
    if (line.startsWith('# ')) {
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      blocks.push({ type: 'h1', text: line.slice(2) })
      i += 1
      continue
    }

    if (line.startsWith('|') && line.includes('|', 1)) {
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      const tableRows = []
      while (i < lines.length && lines[i].startsWith('|') && lines[i].includes('|', 1)) {
        const cells = lines[i].split('|').slice(1, -1).map(c => c.trim())
        if (!cells.every(c => /^[-:]+$/.test(c))) {
          tableRows.push(cells)
        }
        i += 1
      }
      if (tableRows.length) blocks.push({ type: 'table', rows: tableRows })
      continue
    }

    const bq = /^>\s?(.*)$/.exec(line)
    if (bq) {
      flushList()
      flushParagraph(paraBuf)
      paraBuf = []
      blocks.push({ type: 'quote', text: bq[1] })
      i += 1
      continue
    }

    const ul = /^[-*]\s+(.*)$/.exec(line)
    if (ul) {
      flushParagraph(paraBuf)
      paraBuf = []
      pushListLine(false, ul[1])
      i += 1
      continue
    }

    const ol = /^(\d+)\.\s+(.*)$/.exec(line)
    if (ol) {
      flushParagraph(paraBuf)
      paraBuf = []
      pushListLine(true, ol[2])
      i += 1
      continue
    }

    flushList()
    paraBuf.push(line)
    i += 1
  }

  flushList()
  flushParagraph(paraBuf)
  if (inFence && fenceBuf.length) blocks.push({ type: 'code', content: fenceBuf.join('\n') })

  return (
    <div className={styles.md}>
      {blocks.map((b, idx) => {
        const p = `b-${idx}`
        if (b.type === 'h1')
          return (
            <h1 key={p}>{parseInline(b.text, `${p}-h1`)}</h1>
          )
        if (b.type === 'h2')
          return (
            <h2 key={p}>{parseInline(b.text, `${p}-h2`)}</h2>
          )
        if (b.type === 'h3')
          return (
            <h3 key={p}>{parseInline(b.text, `${p}-h3`)}</h3>
          )
        if (b.type === 'quote')
          return (
            <blockquote key={p}>{parseInline(b.text, `${p}-q`)}</blockquote>
          )
        if (b.type === 'table') {
          const [header, ...body] = b.rows
          return (
            <div key={p} className={styles.tableWrap}>
              <table className={styles.mdTable}>
                {header && (
                  <thead>
                    <tr>
                      {header.map((c, ci) => (
                        <th key={ci}>{parseInline(c, `${p}-th-${ci}`)}</th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {body.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((c, ci) => (
                        <td key={ci}>{parseInline(c, `${p}-td-${ri}-${ci}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
        if (b.type === 'code')
          return (
            <pre key={p}>
              <code>{b.content}</code>
            </pre>
          )
        if (b.type === 'list') {
          const ListTag = b.ordered ? 'ol' : 'ul'
          return (
            <ListTag key={p}>
              {b.items.map((item, j) => (
                <li key={`${p}-li-${j}`}>{parseInline(item, `${p}-li-${j}`)}</li>
              ))}
            </ListTag>
          )
        }
        return (
          <p key={p}>{parseInline(b.text, `${p}-p`)}</p>
        )
      })}
    </div>
  )
}

export default function ChatPanel({ onTogglePanel, onStrategies, activeSessionId, loadedMessages, onSessionCreated, isLoggedIn, walletAddress, onTrialExhausted, onConnectWallet, isDark, onToggleTheme }) {
  const [activeCat, setActiveCat] = useState('all')
  const filteredActions = activeCat === 'all'
    ? QUICK_ACTIONS
    : QUICK_ACTIONS.filter(a => a.cat === activeCat)

  const notifyStrategies = useCallback(
    (data, isLive) => {
      if (typeof onStrategies === 'function') onStrategies(data, isLive)
    },
    [onStrategies],
  )

  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sessionId, setSessionId] = useState(null)
  const [streaming, setStreaming] = useState(false)
  const [awaitingFirstToken, setAwaitingFirstToken] = useState(false)
  const [error, setError] = useState(null)
  const [trialUsed, setTrialUsed] = useState(() => !!localStorage.getItem('trial_used'))

  const scrollRef = useRef(null)
  const textareaRef = useRef(null)

  // 会话切换：加载历史消息或清空
  useEffect(() => {
    if (activeSessionId && loadedMessages) {
      setSessionId(activeSessionId)
      setMessages(loadedMessages.map((m, i) => ({ id: `h-${i}`, ...m })))
      setError(null)
    } else if (activeSessionId === null && loadedMessages === null) {
      setSessionId(null)
      setMessages([])
      setError(null)
    }
  }, [activeSessionId, loadedMessages])

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight
    })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, streaming, awaitingFirstToken, scrollToBottom])

  const adjustTextareaHeight = useCallback(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`
  }, [])

  useEffect(() => {
    adjustTextareaHeight()
  }, [input, adjustTextareaHeight])

  const runSend = useCallback(
    async (text) => {
      const trimmed = text.trim()
      if (!trimmed || streaming) return

      // 未登录 + 已用完试用 → 弹钱包连接
      if (!isLoggedIn && trialUsed) {
        onTrialExhausted?.()
        return
      }

      setError(null)
      const userMsg = { id: nextId(), role: 'user', content: trimmed }
      const asstId = nextId()
      const asstMsg = { id: asstId, role: 'assistant', content: '' }

      setMessages((prev) => [...prev, userMsg, asstMsg])
      setInput('')
      setStreaming(true)
      setAwaitingFirstToken(true)

      try {
        for await (const ev of streamChat(trimmed, sessionId)) {
          if (ev.type === 'session' && ev.session_id) {
            setSessionId(ev.session_id)
            onSessionCreated?.(ev.session_id)
          }
          if (ev.type === 'strategies')
            notifyStrategies(ev.data, ev.is_live)
          if (ev.type === 'token' && ev.content) {
            setAwaitingFirstToken(false)
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId
                  ? { ...m, content: m.content + ev.content }
                  : m,
              ),
            )
          }
          if (ev.type === 'done') {
            // 未登录时标记试用已用
            if (!isLoggedIn) {
              setTrialUsed(true)
              localStorage.setItem('trial_used', '1')
            }
            break
          }
        }
      } catch (e) {
        const msg = e?.message || '发送失败，请稍后重试'
        if (msg === 'TRIAL_EXHAUSTED' || msg.includes('403')) {
          setTrialUsed(true)
          localStorage.setItem('trial_used', '1')
          onTrialExhausted?.()
          setMessages((prev) => prev.filter((m) => m.id !== asstId))
        } else {
          setError(msg)
          setMessages((prev) => prev.filter((m) => m.id !== asstId))
        }
      } finally {
        setStreaming(false)
        setAwaitingFirstToken(false)
      }
    },
    [sessionId, streaming, notifyStrategies, isLoggedIn, trialUsed, onTrialExhausted, onSessionCreated],
  )

  const handleSubmit = (e) => {
    e.preventDefault()
    runSend(input)
  }

  const handleKeyDown = (e) => {
    // Shift+Enter 换行（默认行为），Enter 也换行
    // 只有点击发送按钮才发送
  }

  const handleClear = () => {
    if (streaming) return
    setMessages([])
    setSessionId(null)
    setError(null)
  }

  const showWelcome = messages.length === 0

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.logo} aria-hidden>
            ⚡
          </span>
          <span className={styles.title}>Web3 Trading Agent</span>
        </div>
        <div className={styles.headerActions}>
          {!isLoggedIn && (
            <button
              type="button"
              className={styles.walletBtn}
              onClick={() => onConnectWallet?.()}
            >
              🔗 连接钱包
            </button>
          )}
          {isLoggedIn && walletAddress && (
            <span className={styles.walletBadge}>
              {walletAddress.slice(0, 6)}…{walletAddress.slice(-4)}
            </span>
          )}
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => onToggleTheme?.()}
            title={isDark ? '切换亮色' : '切换暗色'}
            aria-label="切换主题"
          >
            {isDark ? '☀️' : '🌙'}
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={handleClear}
            disabled={streaming}
            title="清空对话"
            aria-label="清空对话"
          >
            🗑️
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => onTogglePanel?.()}
            title="切换数据面板"
            aria-label="切换数据面板"
          >
            📊
          </button>
        </div>
      </header>

      <div className={styles.messages} ref={scrollRef}>
        {showWelcome && (
          <div className={styles.welcome}>
            <p className={styles.welcomeTitle}>欢迎使用 Web3 交易助手</p>
            <p className={styles.welcomeSub}>
              基于实时链上与行情数据的智能分析。选择下方快捷场景，或直接输入你的问题。
            </p>
            <div className={styles.catTabs}>
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`${styles.catTab} ${activeCat === c.id ? styles.catTabActive : ''}`}
                  onClick={() => setActiveCat(c.id)}
                >
                  <span className={styles.catTabIcon}>{c.icon}</span>
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
            <div className={styles.quickGrid}>
              {filteredActions.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  className={styles.quickCard}
                  disabled={streaming}
                  onClick={() => runSend(a.prompt)}
                >
                  <span className={styles.quickCardIcon}>{a.icon}</span>
                  <div className={styles.quickCardLabel}>{a.label}</div>
                  <div className={styles.quickCardHint}>{a.hint}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {!showWelcome && (
          <div className={styles.msgList}>
            {messages.map((m) => (
              <div key={m.id} className={styles.msgRow}>
                {m.role === 'user' ? (
                  <>
                    <span className={styles.msgMeta}>你</span>
                    <div className={styles.bubbleUser}>{m.content}</div>
                  </>
                ) : (
                  <>
                    <span className={styles.msgMeta}>助手</span>
                    <div className={styles.bubbleAssistant}>
                      {m.content
                        ? renderMarkdown(m.content)
                        : !streaming && (
                            <span className={styles.welcomeSub}>暂无回复</span>
                          )}
                    </div>
                  </>
                )}
              </div>
            ))}
            {awaitingFirstToken && (
              <div className={styles.typingRow}>
                <span className={styles.typingLabel}>正在思考</span>
                <div className={styles.typingDots} aria-hidden>
                  <span className={styles.dot} />
                  <span className={styles.dot} />
                  <span className={styles.dot} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {error && <div className={styles.errorBanner}>{error}</div>}

      <footer className={styles.footer}>
        <form className={styles.inputWrap} onSubmit={handleSubmit}>
          <textarea
            ref={textareaRef}
            className={styles.textarea}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入交易相关问题，Shift+Enter 换行…"
            disabled={streaming}
            aria-label="消息输入"
          />
          <button
            type="submit"
            className={styles.sendBtn}
            disabled={streaming || !input.trim()}
          >
            发送
          </button>
        </form>
        <p className={styles.hint}>
          点击发送按钮提交 · 实时数据驱动 · AI 建议仅供参考，请 DYOR
        </p>
      </footer>
    </div>
  )
}
