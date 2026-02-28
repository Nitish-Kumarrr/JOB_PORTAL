import { Request, Response , NextFunction, RequestHandler } from "express"
import ErrorHandler from "./errorHandler.js"
export const TryCatch = (controllers:(req:Request,res:Response,next:NextFunction)=>Promise<any>):RequestHandler => async(req,res,next)=>{
    try {
        await controllers(req,res,next)
    } catch (error:any) {
        if(error instanceof ErrorHandler){
            return res.status(error.statusCode).json({
                message:error.message
            })
        }

        console.log(error)

        res.status(500).json({
            message:error.message
        })
    }
}