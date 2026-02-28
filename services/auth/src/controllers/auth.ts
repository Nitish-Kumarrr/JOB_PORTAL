import axios from "axios";
import getBuffer from "../utils/buffer.js";
import { sql } from "../utils/db.js";
import ErrorHandler from "../utils/errorHandler.js";
import { TryCatch } from "../utils/TryCatch.js";
import bcrypt from 'bcrypt';
import jwt from "jsonwebtoken";
import { forgotPasswordTemplate } from "../template.js";
import { publishToTopic } from "../producer.js";
import { redisClient } from "../index.js";


export const registerUser = TryCatch(async (req, res, next) => {
    const { name, email, password, phoneNumber, role, bio } = req.body

    if (!name || !email || !password || !phoneNumber || !role) {
        throw new ErrorHandler(400, "Please provide all the details")
    }

    const existingUser = await sql` SELECT user_id FROM users WHERE email = ${email}`;
    if (existingUser.length > 0) {
        throw new ErrorHandler(409, "User with this email already exists")
    }

    const hashPassword = await bcrypt.hash(password, 10)

    let registerUser;
    if (role === 'recruiter') {
        const [user] = await sql` INSERT INTO users (name, email, password, phone_number, role) 
                        VALUES (${name}, ${email}, ${hashPassword}, ${phoneNumber}, ${role}) RETURNING 
                        user_id, name, email, phone_number, role, created_at
                        `;
        registerUser = user
    } else if (role === 'jobseeker') {

        const file = req.file;
        if (!file) {
            throw new ErrorHandler(400, "Resume is required")
        }

        const fileBuffer = getBuffer(file)
        if (!fileBuffer || !fileBuffer.content) {
            throw new ErrorHandler(500, "Failed to generate Buffer")
        }

        const { data } = await axios.post(`${process.env.UPLOADER_SERVICE}/api/utils/upload`, {
            buffer: fileBuffer.content
        })
        const [user] = await sql`
            INSERT INTO users (name, email, password, phone_number, role, bio, resume, resume_public_id) VALUES 
            (${name}, ${email}, ${hashPassword}, ${phoneNumber}, ${role}, ${bio}, ${data.url}, ${data.public_id}) RETURNING user_id, email, name, phone_number, role, bio, resume, created_at
        `;
        registerUser = user
    }

    const token = jwt.sign({ id: registerUser?.user_id }, process.env.JWT_SEC as string, { expiresIn: "15d" })
    res.status(201).json({ success: true, message: "User Registered Successfully", registerUser, token })
})

export const loginUser = TryCatch(async (req, res, next) => {
    const { email, password } = req.body

    if (!email || !password) {
        throw new ErrorHandler(400, "Please Provide Email and Password")
    }

    const user = await sql` SELECT u.user_id,u.name,u.email,u.password,u.phone_number,u.role,u.bio,u.resume,u.profile_pic,u.subscription,ARRAY_AGG(s.name) FILTER (WHERE s.name IS NOT NULL) as skills FROM users u LEFT JOIN user_skills us ON u.user_id = us.user_id LEFT JOIN skills s ON us.skill_id = s.skill_id WHERE u.email = ${email} GROUP BY u.user_id;`

    if (user.length === 0) {
        throw new ErrorHandler(400, "Invalid Credentials")
    }

    const userObject = user[0]

    const matchPassword = await bcrypt.compare(password, userObject.password)
    if (!matchPassword) {
        throw new ErrorHandler(401, "Invalid Credentials")
    }
    console.log(userObject, "userObject")

    userObject.skills = userObject.skills || []

    delete userObject.password

    const token = jwt.sign({ id: userObject.user_id }, process.env.JWT_SEC as string, { expiresIn: "15d" })
    res.status(200).json({ success: true, message: "User Logged In Successfully", userObject, token })

})

export const forgotPassword = TryCatch(async (req, res, next) => {
    const { email } = req.body;

    if (!email) {
        throw new ErrorHandler(400, "Email is required")
    }

    const users = await sql`SELECT user_id,email FROM users WHERE email = ${email}`

    if (users.length === 0) {
        res.json({
            message: "If the email exists we have sent the reset link"
        })
    }

    const user = users[0]

    const resetToken = jwt.sign({ email: user.email, type: "reset" }, process.env.JWT_SEC as string, { expiresIn: "15m" })

    const resetLink = `${process.env.FRONTEND_URL}/reset/${resetToken}`

    await redisClient.set(`forgot:${email}`,resetToken,{EX:900})

    const message = {
        to: email,
        subject: "Reset Your Password - HireHeaven",
        html: forgotPasswordTemplate(resetLink)
    }

    publishToTopic("send-mail", message).catch((error)=>console.error("Failed to send message",error))

    res.json({
        message: "If the email exists we have sent the reset link"
    })


})

export const resetPassword =  TryCatch(async(req,res,next)=>{
    const {token} = req.params;
    const {password} = req.body;

    let decoded:any ;

    try {
        decoded = jwt.verify(token,process.env.JWT_SEC as string)
    } catch (error) {
        throw new ErrorHandler(400,"Token is expired")
    }

    if(decoded.type !== "reset"){
        throw new ErrorHandler(400,"Invalid Token")
    }

    const email = decoded.email

    const storedToken = await redisClient.get(`forgot:${email}`)

    if(!storedToken || storedToken !== token){
        throw new ErrorHandler(400,"Token has been expired")
    }

    const users = await sql`SELECT user_id FROM users WHERE email = ${email}`

    if(users.length === 0 ){
        throw new ErrorHandler(404,"User Not Found")
    }

    const user = users[0]

    const hashedPassword = await bcrypt.hash(password,10);

    await sql` UPDATE users SET password = ${hashedPassword} WHERE user_id = ${user.user_id}`

    await redisClient.del(`forgot:${email}`)

    res.json({message:"Password has been changed successfully"})

})