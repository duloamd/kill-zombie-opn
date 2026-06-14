import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const PRIVATE_KEY = process.env.PRIVATE_KEY || "";
const OPN_RPC_URL = process.env.OPN_RPC_URL || "https://testnet-rpc.iopn.tech";
const OPN_CHAIN_ID = process.env.OPN_CHAIN_ID ? parseInt(process.env.OPN_CHAIN_ID) : 984;

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "paris",
    },
  },
  networks: {
    localhost: {
      url: "http://127.0.0.1:8545",
    },
    opn: {
      url: OPN_RPC_URL,
      chainId: OPN_CHAIN_ID,
      accounts: PRIVATE_KEY ? [PRIVATE_KEY] : [],
    },
  },
  etherscan: {
    apiKey: { opn: "abc" },
    customChains: [
      {
        network: "opn",
        chainId: OPN_CHAIN_ID,
        urls: {
          apiURL: "https://testnet.iopn.tech/api",
          browserURL: "https://testnet.iopn.tech",
        },
      },
    ],
  },
};

export default config;
