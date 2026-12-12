// Generated from the Thrive commission board (https://thrive-commission-board.pages.dev) data source on 2026-12-07.
// Data only: no logos or branding from that board are used.
// Levels run highest to lowest. null = the agent cannot contract at that level for this product.
// lead = the product that holds the carrier column on the board (the others are marked extra there).

export type ThriveDivision = "brokerage" | "loa";
export type ThriveProduct = { name: string; lead: boolean; rates: (number | null)[] };
export type ThriveCarrier = { carrier: string; products: ThriveProduct[] };

export const THRIVE_LEVELS: Record<ThriveDivision, string[]> = {
  brokerage: ["150","145","140","135","130","125","120","115","110","105","100","95","90","85","80"],
  loa: ["50","45","40","35","30"],
};

export const THRIVE_GRID: Record<ThriveDivision, ThriveCarrier[]> = {
  brokerage: [
  { carrier: "Transamerica", products: [
    { name: "Express Select", lead: true, rates: [140,135,130,125,120,115,110,105,100,95,90,85,80,75,70] },
    { name: "FFIUL", lead: false, rates: [120,110,105,100,95,90,85,80,75,75,65,60,60,55,50] },
  ] },
  { carrier: "CICA Life", products: [
    { name: "Final Expense - Standard", lead: true, rates: [130,130,125,125,120,120,null,null,null,null,null,null,null,null,null] },
    { name: "Final Expense - Guaranteed Issue", lead: false, rates: [80,80,70,70,70,70,null,null,null,null,null,null,null,null,null] },
  ] },
  { carrier: "Corebridge Financial", products: [
    { name: "SIWL MAX", lead: true, rates: [132,127,117,112,105,102,97,92,87,82,72,62,57,57,57] },
    { name: "GIWL", lead: false, rates: [82.5,80,77.5,75,72.5,70,67.5,65,62.5,60,55,50,45,45,45] },
    { name: "QoL - IUL", lead: false, rates: [100,95,90,85,80,75,70,65,60,55,50,45,40,40,40] },
    { name: "QoL - UL", lead: false, rates: [100,95,90,85,80,75,70,65,60,55,50,45,40,40,40] },
    { name: "QoL - Flex Term", lead: false, rates: [105,100,95,90,85,80,75,70,65,60,55,50,45,45,45] },
  ] },
  { carrier: "American Home Life", products: [
    { name: "Final Expense - Standard/Preferred, Ages 40-79", lead: true, rates: [135,130,125,120,115,110,105,100,100,90,85,80,75,70,65] },
    { name: "Final Expense - Standard/Preferred, Ages 80-84", lead: false, rates: [125,120,115,110,105,100,95,90,90,80,75,70,65,60,55] },
    { name: "Final Expense - Standard/Preferred, Ages 85-89", lead: false, rates: [115,110,105,100,95,90,85,80,80,70,65,60,55,50,45] },
    { name: "Final Expense - Modified, Ages 40-75", lead: false, rates: [135,130,125,120,115,110,105,100,100,90,85,80,75,70,65] },
  ] },
  { carrier: "American Amicable", products: [
    { name: "SafeCare Term - 20-30 Year Level", lead: false, rates: [155,150,145,140,135,130,125,120,115,110,105,100,95,90,85] },
    { name: "SafeCare Term - 15 Year Level", lead: false, rates: [140,135,130,125,120,115,110,105,100,95,90,85,80,75,70] },
    { name: "SafeCare Term - 10 Year Level", lead: false, rates: [135,130,125,120,115,110,105,100,95,90,85,80,75,70,65] },
    { name: "SecureLife Plus - Ages 0-60", lead: false, rates: [155,150,145,140,135,130,125,120,115,110,105,100,95,90,85] },
    { name: "SecureLife Plus - Ages 61-80", lead: false, rates: [135,130,125,120,115,110,105,100,95,90,85,80,75,70,65] },
    { name: "Survivor Protector", lead: false, rates: [150,145,140,135,130,125,120,115,110,105,100,95,90,85,80] },
    { name: "Home Protector", lead: false, rates: [145,140,135,130,125,120,115,110,105,100,95,90,85,80,75] },
    { name: "Platinum Solution Legacy - Ages 50-79", lead: false, rates: [140,135,130,125,120,115,110,105,100,95,90,85,80,75,70] },
    { name: "Platinum Solution Family Plan - Ages 0-49", lead: false, rates: [140,135,130,125,120,115,110,105,100,95,90,85,80,75,70] },
    { name: "Platinum Solution Legacy - Ages 80-85", lead: false, rates: [105,100,95,90,85,80,75,70,65,60,55,50,45,40,35] },
    { name: "Senior/Family Choice - Immediate Death Benefit, Ages 0-79", lead: true, rates: [135,130,125,120,115,110,105,100,95,90,85,80,75,70,65] },
    { name: "Senior/Family Choice - ROP or Graded, Ages 0-79", lead: false, rates: [120,115,110,105,100,95,90,85,80,75,70,65,60,55,50] },
    { name: "Senior/Family Choice - Immediate Death Benefit, Ages 80-85", lead: false, rates: [100,95,90,85,80,75,70,65,60,55,50,45,40,35,30] },
    { name: "Senior/Family Choice - ROP or Graded, Ages 80-85", lead: false, rates: [100,95,90,85,80,75,70,65,60,55,50,45,40,35,30] },
    { name: "Security Protector", lead: false, rates: [120,115,110,105,100,95,90,85,80,75,70,65,60,55,50] },
    { name: "Security Solution", lead: false, rates: [120,115,110,105,100,95,90,85,80,75,70,65,60,55,50] },
    { name: "Easy Term - 20 Year Level", lead: false, rates: [120,115,110,105,100,95,90,85,80,75,70,65,60,55,50] },
    { name: "Easy Term - 30 Year Level", lead: false, rates: [120,115,110,105,100,95,90,85,80,75,70,65,60,55,50] },
    { name: "Easy Term - 10 Year Level", lead: false, rates: [100,95,90,85,80,75,70,65,60,55,50,45,40,35,30] },
    { name: "Intelligent Choice", lead: false, rates: [115,110,105,100,95,90,85,80,75,70,65,60,55,50,45] },
    { name: "Term Made Simple - 20-30 Year Level", lead: false, rates: [115,110,105,100,95,90,85,80,75,70,65,60,55,50,45] },
    { name: "Term Made Simple - 15 Year Level", lead: false, rates: [104,99,94,89,84,79,74,69,64,59,54,49,44,39,34] },
    { name: "Term Made Simple - 10 Year Level", lead: false, rates: [92,87,82,77,72,67,62,57,52,47,42,37,32,27,22] },
  ] },
  { carrier: "Combined Insurance", products: [
    { name: "GL Preferred (0-75)", lead: true, rates: [135,130,125,120,115,110,105,100,95,90,85,80,75,72.5,70] },
    { name: "GL Preferred (76-80)", lead: false, rates: [106,102,98,94,90,86,82,78,74,70,66,62,58,56,54] },
    { name: "GL Standard (0-75)", lead: false, rates: [115,110,105,100,95,90,85,80,75,70,65,60,55,52.5,50] },
    { name: "GL Standard (76-80)", lead: false, rates: [87,84,81,78,75,72,69,66,63,60,57,54,51,49.5,48] },
    { name: "GL Sub-Standard (0-75)", lead: false, rates: [105,100,95,90,85,80,75,70,65,60,55,50,45,42.5,40] },
    { name: "GL Sub-Standard (76-80)", lead: false, rates: [77,74,71,68,65,62,59,56,53,50,47,44,41,39.5,38] },
    { name: "GL Graded (0-75)", lead: false, rates: [62.5,60,57.5,55,52.5,50,47.5,45,42.5,40,37.5,35,32.5,31.25,30] },
    { name: "GL Graded (76-80)", lead: false, rates: [33.5,32,30.5,29,27.5,26,24.5,23,21.5,20,18.5,17,15.5,14.75,14] },
  ] },
  { carrier: "Aetna", products: [
    { name: "ACC Final Expense - Level Benefit", lead: true, rates: [130,125,120,115,115,107.5,100,100,92.5,85,85,77.5,70,70,70] },
    { name: "ACC Final Expense - Modified Benefit", lead: false, rates: [120,115,110,105,105,97.5,90,90,82.5,75,75,67.5,60,60,60] },
  ] },
  { carrier: "Aflac", products: [
    { name: "FEX", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,80,70,70,70] },
  ] },
  { carrier: "Americo", products: [
    { name: "FEX", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,70,70] },
  ] },
  { carrier: "InstaBrain", products: [
    { name: "Final Expense - Rapid Decision Final Expense WL", lead: true, rates: [130,125,120,115,110,105,100,97.5,95,92.5,90,null,null,null,null] },
    { name: "Final Expense - Rapid Decision Senior Life", lead: false, rates: [100,95,90,85,80,75,70,65,60,55,50,45,40,35,30] },
    { name: "Final Expense - Rapid Decision Guaranteed Issue", lead: false, rates: [75,70,65,60,55,50,45,42.5,40,37.5,35,null,null,null,null] },
    { name: "Term Life - Hybrid Term", lead: false, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "Term Life - Pure Term", lead: false, rates: [125,120,115,110,105,100,95,90,85,80,75,70,65,60,55] },
    { name: "Term Life - InstaBrain Life", lead: false, rates: [125,120,115,110,105,100,95,90,85,80,75,null,null,null,null] },
  ] },
  { carrier: "Ethos", products: [
    { name: "Ethos Accumulation IUL - Up to Target", lead: false, rates: [135,130,125,120,115,110,105,100,95,90,85,80,75,70,65] },
    { name: "Ethos Indexed Universal Life", lead: false, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "Ethos Term Life Prime", lead: false, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "Ethos Term Life Choice", lead: false, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "TruStage Advantage Whole Life - Ages 60-80", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "TruStage Advantage Whole Life - Ages 18-59", lead: false, rates: [73.7,70.87,68.03,65.2,62.37,59.53,56.7,53.87,51.03,48.2,45.37,42.53,39.7,36.87,34.03] },
    { name: "TruStage Advantage Whole Life - Ages 81-85", lead: false, rates: [73.7,70.87,68.03,65.2,62.37,59.53,56.7,53.87,51.03,48.2,45.37,42.53,39.7,36.87,34.03] },
    { name: "TruStage Term Life", lead: false, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "TruStage Term Life - AD Benefit Rider", lead: false, rates: [95,90,85,80,75,70,65,60,55,50,45,40,35,30,25] },
    { name: "TruStage Guaranteed Acceptance Whole Life", lead: false, rates: [48,45,42,39,36,33,30,27,24,21,18,15,12,9,6] },
  ] },
  { carrier: "Baltimore Life", products: [
    { name: "Final Expense - iProvide", lead: true, rates: [130,125,120,115,110,105,105,95,90,85,80,75,70,65,60] },
  ] },
  { carrier: "Foresters Financial", products: [
    { name: "FEX", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "Strong Foundation", lead: false, rates: [145,140,135,130,125,120,115,110,105,105,100,95,85,75,70] },
  ] },
  { carrier: "F&G Life", products: [
    { name: "Pathsetter", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
  ] },
  { carrier: "Kansas City Life", products: [
    { name: "Term", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
  ] },
  { carrier: "Liberty Bankers", products: [
    { name: "Final Expense - Simplified Issue", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "Whole Life - Flex for Life", lead: false, rates: [117,115,110,105,100,95,90,85,80,75,70,65,60,55,50] },
  ] },
  { carrier: "Mutual of Omaha", products: [
    { name: "Living Promise / IUL-E", lead: true, rates: [130,125,120,115,110,105,100,95,90,86,82,78,70,65,61] },
    { name: "TLE", lead: false, rates: [145,140,135,130,125,120,115,110,105,100,95,90,85,80,75] },
  ] },
  { carrier: "NewBridge", products: [
    { name: "FEX", lead: true, rates: [130,125,120,115,110,105,100,95,95,85,80,75,70,65,60] },
    { name: "EMC Term", lead: false, rates: [135,130,125,120,115,110,105,100,100,90,85,80,75,70,65] },
  ] },
  { carrier: "Royal Neighbors", products: [
    { name: "FEX", lead: true, rates: [130,125,120,115,110,105,100,95,95,85,80,75,70,70,70] },
  ] },
  { carrier: "Columbus Life", products: [
    { name: "Indexed Universal Life - Simplified Issue", lead: true, rates: [130,125,120,115,110,105,100,95,90,85,80,75,70,65,60] },
    { name: "Universal Life", lead: false, rates: [105,100,95,90,85,80,75,70,65,60,null,null,null,null,null] },
    { name: "Term Life", lead: false, rates: [75,70,65,60,55,50,null,null,null,null,null,null,null,null,null] },
  ] },
  { carrier: "Illinois Mutual", products: [
    { name: "Simplified Issue Whole Life", lead: true, rates: [125,120,115,110,105,100,95,90,85,80,75,70,65,60,60] },
  ] },
  { carrier: "United Home Life", products: [
    { name: "FEX", lead: true, rates: [120,115,110,105,100,95,90,85,80,75,70,65,65,65,60] },
  ] },
  { carrier: "Lafayette Life", products: [
    { name: "Patriot & Contender", lead: true, rates: [120,115,110,105,100,95,90,85,80,70,65,60,55,55,55] },
    { name: "Whole Life - Heritage", lead: false, rates: [115,110,105,100,95,90,85,80,75,70,65,60,55,55,55] },
  ] },
  { carrier: "Physicians Mutual", products: [
    { name: "Final Expense", lead: true, rates: [120,115,110,105,100,95,90,85,80,null,null,null,null,null,null] },
  ] },
  { carrier: "Pekin Insurance", products: [
    { name: "Term Life - 30 Year Term", lead: true, rates: [115,110,105,100,95,90,85,80,75,70,65,60,60,60,60] },
    { name: "Whole Life - 30 Pay", lead: false, rates: [105,100,95,90,87.5,85,80,75,70,65,60,55,55,55,55] },
    { name: "Whole Life - 15 Pay", lead: false, rates: [95,90,85,80,77.5,75,70,65,60,55,50,45,45,45,45] },
    { name: "Whole Life - Simplified Issue 30 Pay", lead: false, rates: [70,65,60,57.5,56.25,55,50,45,40,35,30,25,25,25,25] },
  ] },
  { carrier: "Trinity Life", products: [
    { name: "Golden Eagle FE - Simplified Issue, Ages 50-80", lead: true, rates: [115,110,105,100,95,90,85,80,75,70,65,60,55,50,null] },
    { name: "Golden Eagle FE - Graded Benefit, Ages 50-80", lead: false, rates: [105,100,95,90,85,80,75,70,67.5,65,60,55,50,45,null] },
    { name: "Golden Eagle FE - Simplified Issue, Ages 81-85", lead: false, rates: [70,67.5,65,62.5,60,57.5,55,50,47.5,45,40,35,30,25,null] },
    { name: "First Term - 15 Year", lead: false, rates: [100,95,90,85,80,77.5,75,70,67.5,65,60,60,50,45,null] },
    { name: "First Term - 20 Year", lead: false, rates: [100,95,90,85,80,77.5,75,70,67.5,65,60,60,50,45,null] },
    { name: "First Term - 30 Year", lead: false, rates: [100,95,90,85,80,77.5,75,70,67.5,65,60,60,50,45,null] },
    { name: "First Term - 10 Year", lead: false, rates: [90,85,80,75,70,67.5,65,60,57.5,55,50,50,45,40,null] },
    { name: "First Whole Life - Life Pay", lead: false, rates: [90,85,80,75,70,67.5,65,60,57.5,55,50,47.5,45,40,null] },
    { name: "First Whole Life - 10 Pay", lead: false, rates: [65,60,55,50,47.5,45,42.5,40,37.5,36,35,33.5,32,30,null] },
    { name: "First Whole Life - Single Pay", lead: false, rates: [11,10,9.5,9,8.5,8,7.5,7,6.5,6,5.5,5.4,5.25,5,null] },
    { name: "Family Protector - Class 1", lead: false, rates: [90,85,80,75,70,65,60,55,50,47.5,45,42.5,40,37.5,null] },
    { name: "Family Protector - Class 2", lead: false, rates: [58,55,52,50,45,42,39,37.5,35,33.5,32,30,27.5,25,null] },
    { name: "Value Builder", lead: false, rates: [65,62.5,60,57.5,55,52.5,50,47.5,45,42.5,40,35,32.5,30,null] },
    { name: "Annuity - Flex I", lead: false, rates: [5.25,4.9,4.5,4.2,3.75,3.4,3,2.8,2.8,2.7,2.6,2.5,2.35,2.25,null] },
    { name: "Annuity - Max I", lead: false, rates: [3.19,2.93,2.63,2.4,2.06,1.8,1.5,1.43,1.43,1.39,1.35,1.35,1.35,1.31,null] },
    { name: "Annuity - Max III", lead: false, rates: [1.31,1.24,1.13,1.05,0.94,0.83,0.75,0.68,0.68,0.64,0.6,0.6,0.6,0.56,null] },
  ] },
  { carrier: "National Life Group", products: [
    { name: "Rapid Protect", lead: true, rates: [110,105,100,95,90,85,80,75,70,65,60,55,50,45,40] },
  ] },
  { carrier: "Guarantee Trust Life", products: [
    { name: "Heritage", lead: true, rates: [90,85,80,75,70,65,60,55,55,50,50,45,45,45,45] },
  ] },
  { carrier: "Gerber Life", products: [
    { name: "Whole Life - Simplified Issue", lead: true, rates: [80,77,74,71,68,65,null,null,null,null,null,null,null,null,null] },
    { name: "Whole Life - Guaranteed Issue", lead: false, rates: [70,65,60,55,50,45,null,null,null,null,null,null,null,null,null] },
  ] },
  ],
  loa: [
  { carrier: "Transamerica", products: [
    { name: "Express Select", lead: true, rates: [50,45,40,35,30] },
    { name: "FFIUL", lead: false, rates: [32.5,30,25,22.5,20] },
  ] },
  { carrier: "CICA Life", products: [
    { name: "Final Expense - Standard", lead: true, rates: [50,45,40,35,30] },
    { name: "Final Expense - Guaranteed Issue", lead: false, rates: [30,25,22.5,20,17.5] },
  ] },
  { carrier: "Corebridge Financial", products: [
    { name: "SIWL MAX", lead: true, rates: [45,40,37.5,32.5,27.5] },
    { name: "GIWL", lead: false, rates: [35,32.5,27.5,25,20] },
    { name: "QoL - IUL", lead: false, rates: [32.5,27.5,25,22.5,20] },
    { name: "QoL - UL", lead: false, rates: [32.5,27.5,25,22.5,20] },
    { name: "QoL - Flex Term", lead: false, rates: [35,32.5,27.5,25,20] },
  ] },
  { carrier: "American Home Life", products: [
    { name: "Final Expense - Standard/Preferred, Ages 40-79", lead: true, rates: [50,45,40,35,30] },
    { name: "Final Expense - Standard/Preferred, Ages 80-84", lead: false, rates: [45,40,35,30,27.5] },
    { name: "Final Expense - Standard/Preferred, Ages 85-89", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "Final Expense - Modified, Ages 40-75", lead: false, rates: [50,45,40,35,30] },
  ] },
  { carrier: "American Amicable", products: [
    { name: "SafeCare Term - 20-30 Year Level", lead: false, rates: [62.5,55,50,42.5,37.5] },
    { name: "SafeCare Term - 15 Year Level", lead: false, rates: [52.5,47.5,42.5,37.5,32.5] },
    { name: "SafeCare Term - 10 Year Level", lead: false, rates: [50,45,40,35,30] },
    { name: "SecureLife Plus - Ages 0-60", lead: false, rates: [62.5,55,50,42.5,37.5] },
    { name: "SecureLife Plus - Ages 61-80", lead: false, rates: [50,45,40,35,30] },
    { name: "Survivor Protector", lead: false, rates: [60,52.5,47.5,40,35] },
    { name: "Home Protector", lead: false, rates: [55,50,45,40,32.5] },
    { name: "Platinum Solution Legacy - Ages 50-79", lead: false, rates: [52.5,47.5,42.5,37.5,32.5] },
    { name: "Platinum Solution Family Plan - Ages 0-49", lead: false, rates: [52.5,47.5,42.5,37.5,32.5] },
    { name: "Platinum Solution Legacy - Ages 80-85", lead: false, rates: [32.5,30,25,22.5,20] },
    { name: "Senior/Family Choice - Immediate Death Benefit, Ages 0-79", lead: true, rates: [50,45,40,35,30] },
    { name: "Senior/Family Choice - ROP or Graded, Ages 0-79", lead: false, rates: [40,37.5,32.5,30,25] },
    { name: "Senior/Family Choice - Immediate Death Benefit, Ages 80-85", lead: false, rates: [30,27.5,22.5,20,17.5] },
    { name: "Senior/Family Choice - ROP or Graded, Ages 80-85", lead: false, rates: [30,27.5,22.5,20,17.5] },
    { name: "Security Protector", lead: false, rates: [40,37.5,32.5,30,25] },
    { name: "Security Solution", lead: false, rates: [40,37.5,32.5,30,25] },
    { name: "Easy Term - 20 Year Level", lead: false, rates: [40,37.5,32.5,30,25] },
    { name: "Easy Term - 30 Year Level", lead: false, rates: [40,37.5,32.5,30,25] },
    { name: "Easy Term - 10 Year Level", lead: false, rates: [30,27.5,22.5,20,17.5] },
    { name: "Intelligent Choice", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "Term Made Simple - 20-30 Year Level", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "Term Made Simple - 15 Year Level", lead: false, rates: [32.5,27.5,25,22.5,20] },
    { name: "Term Made Simple - 10 Year Level", lead: false, rates: [25,22.5,20,17.5,15] },
  ] },
  { carrier: "Combined Insurance", products: [
    { name: "GL Preferred (0-75)", lead: true, rates: [50,45,40,35,30] },
    { name: "GL Preferred (76-80)", lead: false, rates: [40,35,30,27.5,22.5] },
    { name: "GL Standard (0-75)", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "GL Standard (76-80)", lead: false, rates: [32.5,30,27.5,22.5,20] },
    { name: "GL Sub-Standard (0-75)", lead: false, rates: [32.5,30,25,22.5,20] },
    { name: "GL Sub-Standard (76-80)", lead: false, rates: [27.5,25,22.5,20,17.5] },
    { name: "GL Graded (0-75)", lead: false, rates: [22.5,20,17.5,15,12.5] },
    { name: "GL Graded (76-80)", lead: false, rates: [10,10,7.5,7.5,7.5] },
  ] },
  { carrier: "Aetna", products: [
    { name: "ACC Final Expense - Level Benefit", lead: true, rates: [50,45,40,35,30] },
    { name: "ACC Final Expense - Modified Benefit", lead: false, rates: [45,40,35,30,27.5] },
  ] },
  { carrier: "Aflac", products: [
    { name: "FEX", lead: true, rates: [50,45,40,35,30] },
  ] },
  { carrier: "Americo", products: [
    { name: "FEX", lead: true, rates: [50,45,40,35,30] },
  ] },
  { carrier: "InstaBrain", products: [
    { name: "Final Expense - Rapid Decision Final Expense WL", lead: true, rates: [50,45,40,35,30] },
    { name: "Final Expense - Rapid Decision Senior Life", lead: false, rates: [27.5,25,22.5,20,17.5] },
    { name: "Final Expense - Rapid Decision Guaranteed Issue", lead: false, rates: [20,17.5,15,12.5,12.5] },
    { name: "Term Life - Hybrid Term", lead: false, rates: [45,40,35,30,27.5] },
    { name: "Term Life - Pure Term", lead: false, rates: [42.5,37.5,32.5,30,25] },
    { name: "Term Life - InstaBrain Life", lead: false, rates: [42.5,37.5,32.5,30,25] },
  ] },
  { carrier: "Ethos", products: [
    { name: "Ethos Accumulation IUL - Up to Target", lead: false, rates: [52.5,47.5,42.5,37.5,32.5] },
    { name: "Ethos Indexed Universal Life", lead: false, rates: [50,45,40,35,30] },
    { name: "Ethos Term Life Prime", lead: false, rates: [50,45,40,35,30] },
    { name: "Ethos Term Life Choice", lead: false, rates: [50,45,40,35,30] },
    { name: "TruStage Advantage Whole Life - Ages 60-80", lead: true, rates: [50,45,40,35,30] },
    { name: "TruStage Advantage Whole Life - Ages 18-59", lead: false, rates: [27.5,25,22.5,20,17.5] },
    { name: "TruStage Advantage Whole Life - Ages 81-85", lead: false, rates: [27.5,25,22.5,20,17.5] },
    { name: "TruStage Term Life", lead: false, rates: [50,45,40,35,30] },
    { name: "TruStage Term Life - AD Benefit Rider", lead: false, rates: [27.5,25,22.5,20,17.5] },
    { name: "TruStage Guaranteed Acceptance Whole Life", lead: false, rates: [10,10,10,7.5,7.5] },
  ] },
  { carrier: "Baltimore Life", products: [
    { name: "Final Expense - iProvide", lead: true, rates: [50,45,40,35,30] },
  ] },
  { carrier: "Foresters Financial", products: [
    { name: "FEX", lead: true, rates: [50,45,40,35,30] },
    { name: "Strong Foundation", lead: false, rates: [62.5,55,50,42.5,37.5] },
  ] },
  { carrier: "F&G Life", products: [
    { name: "Pathsetter", lead: true, rates: [50,45,40,35,30] },
  ] },
  { carrier: "Kansas City Life", products: [
    { name: "Term", lead: true, rates: [50,45,40,35,30] },
  ] },
  { carrier: "Liberty Bankers", products: [
    { name: "Final Expense - Simplified Issue", lead: true, rates: [50,45,40,35,30] },
    { name: "Whole Life - Flex for Life", lead: false, rates: [42.5,40,35,30,25] },
  ] },
  { carrier: "Mutual of Omaha", products: [
    { name: "Living Promise / IUL-E", lead: true, rates: [50,45,40,35,30] },
    { name: "TLE", lead: false, rates: [57.5,52.5,47.5,40,35] },
  ] },
  { carrier: "NewBridge", products: [
    { name: "FEX", lead: true, rates: [50,45,40,35,30] },
    { name: "EMC Term", lead: false, rates: [52.5,47.5,42.5,37.5,32.5] },
  ] },
  { carrier: "Royal Neighbors", products: [
    { name: "FEX", lead: true, rates: [50,45,40,35,30] },
  ] },
  { carrier: "Columbus Life", products: [
    { name: "Indexed Universal Life - Simplified Issue", lead: true, rates: [50,45,40,35,30] },
    { name: "Universal Life", lead: false, rates: [35,32.5,27.5,25,20] },
    { name: "Term Life", lead: false, rates: [25,22.5,20,17.5,15] },
  ] },
  { carrier: "Illinois Mutual", products: [
    { name: "Simplified Issue Whole Life", lead: true, rates: [47.5,42.5,37.5,32.5,27.5] },
  ] },
  { carrier: "United Home Life", products: [
    { name: "FEX", lead: true, rates: [45,40,35,30,27.5] },
  ] },
  { carrier: "Lafayette Life", products: [
    { name: "Patriot & Contender", lead: true, rates: [42.5,37.5,32.5,30,25] },
    { name: "Whole Life - Heritage", lead: false, rates: [42.5,37.5,32.5,30,25] },
  ] },
  { carrier: "Physicians Mutual", products: [
    { name: "Final Expense", lead: true, rates: [50,45,40,35,30] },
  ] },
  { carrier: "Pekin Insurance", products: [
    { name: "Term Life - 30 Year Term", lead: true, rates: [42.5,37.5,32.5,30,25] },
    { name: "Whole Life - 30 Pay", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "Whole Life - 15 Pay", lead: false, rates: [32.5,30,25,22.5,20] },
    { name: "Whole Life - Simplified Issue 30 Pay", lead: false, rates: [20,17.5,15,12.5,12.5] },
  ] },
  { carrier: "Trinity Life", products: [
    { name: "Golden Eagle FE - Simplified Issue, Ages 50-80", lead: true, rates: [42.5,37.5,32.5,30,25] },
    { name: "Golden Eagle FE - Graded Benefit, Ages 50-80", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "Golden Eagle FE - Simplified Issue, Ages 81-85", lead: false, rates: [25,22.5,20,17.5,15] },
    { name: "First Term - 15 Year", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "First Term - 20 Year", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "First Term - 30 Year", lead: false, rates: [37.5,35,30,27.5,22.5] },
    { name: "First Term - 10 Year", lead: false, rates: [32.5,30,25,22.5,20] },
    { name: "First Whole Life - Life Pay", lead: false, rates: [32.5,30,25,22.5,20] },
    { name: "First Whole Life - 10 Pay", lead: false, rates: [22.5,20,17.5,15,12.5] },
    { name: "First Whole Life - Single Pay", lead: false, rates: [2.5,2.5,2.5,2.5,2.5] },
    { name: "Family Protector - Class 1", lead: false, rates: [30,25,22.5,20,17.5] },
    { name: "Family Protector - Class 2", lead: false, rates: [20,17.5,17.5,15,12.5] },
    { name: "Value Builder", lead: false, rates: [25,22.5,20,17.5,15] },
    { name: "Annuity - Flex I", lead: false, rates: [2.5,2.5,2.5,1.17,1] },
    { name: "Annuity - Max I", lead: false, rates: [0.87,0.78,0.69,0.61,0.52] },
    { name: "Annuity - Max III", lead: false, rates: [0.38,0.35,0.31,0.27,0.23] },
  ] },
  { carrier: "National Life Group", products: [
    { name: "Rapid Protect", lead: true, rates: [40,35,30,27.5,22.5] },
  ] },
  { carrier: "Guarantee Trust Life", products: [
    { name: "Heritage", lead: true, rates: [32.5,30,27.5,22.5,20] },
  ] },
  { carrier: "Gerber Life", products: [
    { name: "Whole Life - Simplified Issue", lead: true, rates: [32.5,30,27.5,22.5,20] },
    { name: "Whole Life - Guaranteed Issue", lead: false, rates: [22.5,20,17.5,15,15] },
  ] },
  ],
};
