import express from "express";
import dotenv from "dotenv";
import userRoutes from "./routes/user.js"
import cors from "cors";
dotenv.config()

const app = express();

const PORT = process.env.PORT || 5099;

app.use(express.json())
app.use(cors())

app.use("/api/user",userRoutes)

app.listen(PORT,()=>{
    console.log(`User Service is Running on PORT:${PORT}`)
})