import { NextFunction, Request, RequestHandler, Response } from "express";
import { ErrorHandler } from "./errorHandler";
export const TryCatch= (controller:(req:Request, res:Response, next:NextFunction)=>Promise<any>):RequestHandler=> async(req,res,next)=>{
    try {
        controller(req,res,next)
    } catch (error:any) {
        if(error instanceof ErrorHandler){
            return res.status(error.statusCode).json({
                message:error.message
            })
        }
        console.log(error)
        return res.status(500).json({
            message:error.message
        })
    }
}