import axios from "axios";
import { AuthenticatedRequest } from "../middleware/auth";
import getBuffer from "../utils/buffer";
import { sql } from "../utils/db";
import { ErrorHandler } from "../utils/errorHandler";
import { TryCatch } from "../utils/TryCatch";
import dotenv from "dotenv";
import { applicationStatusUpdateTemplate } from "../template";
import { publishToTopic } from "../producer";

dotenv.config();

export const createCompany = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const user = req.user;

    if(!user){
        throw new ErrorHandler(401,"Unauthorized")
    }
    if(user.role !== "recruiter"){
        throw new ErrorHandler(403,"Forbidden: Only recruiters can create companies")
    }

    const {name,description,website} = req.body;
    const file = req.file;

    if(!name || !description || !website){
        throw new ErrorHandler(400,"All fields are required")
    }

    const existingCompany = await sql` SELECT company_id FROM companies WHERE name = ${name}`;
    if(existingCompany.length > 0){
        throw new ErrorHandler(409,`Company with the name ${name} already exists`)
    }

    if(!file){
        throw new ErrorHandler(400,"Company logo is required")
    }

    const fileBuffer = getBuffer(file);
    if(!fileBuffer || !fileBuffer.content){
        throw new ErrorHandler(500,"Failed to generate file buffer")
    }

    const {data} = await axios.post(`${process.env.UPLOADER_SERVICE}/api/utils/upload`,{
        buffer:fileBuffer.content
    })

    const [newCompany] = await sql`
        INSERT INTO companies(name,description,website,logo,logo_public_id,recruiter_id) VALUES(${name},${description},${website},${data.url},${data.public_id},${user.user_id})
        RETURNING *;
    `
    res.json({message:"Company created successfully",company:newCompany})
    
})

export const deleteCompany = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const user = req.user;  

    if(!user){
        throw new ErrorHandler(401,"Unauthorized")
    }
    const {companyId} = req.params;

    const company = await sql`SELECT * FROM companies WHERE company_id = ${companyId} AND recruiter_id = ${user.user_id}`;
    if(company.length === 0){
        throw new ErrorHandler(404,"Company not found")
    }
    await sql`DELETE FROM companies WHERE company_id = ${companyId}`;
    res.json({message:"Company and all associated jobs is deleted successfully"})

})

export const createJob = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const user =  req.user;
    if(!user){
        throw new ErrorHandler(401,"Unauthorized")
    }
    if(user.role !== "recruiter"){
        throw new ErrorHandler(403,"Forbidden: Only recruiters can create jobs")
    }
    const {title,description,salary,location,job_type,work_location,company_id,openings,role} = req.body;

    if(!title || !description || !location || !job_type || !work_location || !company_id || !openings || !role){
        throw new ErrorHandler(400,"All fields are required")
    }
    const company = await sql`SELECT * FROM companies WHERE company_id = ${company_id} AND recruiter_id = ${user.user_id}`;
    if(company.length === 0){
        throw new ErrorHandler(404,"Company not found")
    }
    const [newJob] = await sql`
        INSERT INTO jobs(title,description,salary,location,job_type,work_location,company_id,openings,role,posted_by_recruiter_id) 
        VALUES(${title},${description},${salary},${location},${job_type},${work_location},${company_id},${openings},${role},${user.user_id})
        RETURNING *;
    `
    res.json({message:"Job created successfully",job:newJob})
})

export const updateJob = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const user = req.user;  
    if(!user){
        throw new ErrorHandler(401,"Unauthorized")
    }
    if(user.role !== "recruiter"){
        throw new ErrorHandler(403,"Forbidden: Only recruiters can update jobs")
    }
    const {jobId} = req.params;
    const {title,description,salary,location,job_type,work_location,openings,role,is_active} = req.body;

    const job = await sql`SELECT * FROM jobs WHERE job_id = ${jobId} AND posted_by_recruiter_id = ${user.user_id}`;
    if(job.length === 0){
        throw new ErrorHandler(404,"Job not found")
    }
    const updatedJob = await sql`UPDATE jobs SET title = COALESCE(${title},title),
        description = COALESCE(${description},description),
        salary = COALESCE(${salary},salary),
        location = COALESCE(${location},location),
        job_type = COALESCE(${job_type},job_type),
        work_location = COALESCE(${work_location},work_location),
        openings = COALESCE(${openings},openings),
        role = COALESCE(${role},role),
        is_active = COALESCE(${is_active},is_active)
        WHERE job_id = ${jobId} RETURNING *;    
    `
    res.json({message:"Job updated successfully",job:updatedJob[0]})
})

export const getAllCompanies = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const companies = await sql`SELECT company_id,name,description,website,logo FROM companies WHERE recruiter_id = ${req.user?.user_id}`;
    res.json(companies)
})

export const getCompanyById = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const {companyId} = req.params;
    const company = await sql`SELECT company_id,name,description,website,logo FROM companies WHERE company_id = ${companyId}`;
    if(company.length === 0){
        throw new ErrorHandler(404,"Company not found")
    }
    res.json({company:company[0]})
})

export const getCompanyDetails = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const {id} = req.params;
    if(!id){
        throw new ErrorHandler(400,"Company ID is required")
    }
    const [companyData]= await sql`SELECT c.*,COALESCE((SELECT json_agg(j.*) FROM jobs j WHERE j.company_id = c.company_id),'[]'::json) AS jobs FROM companies c WHERE c.company_id = ${id} GROUP BY c.company_id;`;
    if(!companyData){
        throw new ErrorHandler(404,"Company not found")
    }
    res.json({company:companyData})
})
export const getAllActiveJobs = TryCatch(async(req,res)=>{
    const {title,location} = req.query as {title?:string,location?:string};

    let query = `SELECT j.job_id,j.title,j.description,j.salary,j.location,j.job_type,j.work_location,j.openings,j.role,j.created_at,c.company_id AS company_id,c.name AS company_name,c.logo AS company_logo FROM jobs j JOIN companies c ON j.company_id = c.company_id WHERE j.is_active = true`

    
    const values = [];
    let paramIndex = 1;
    if(title){
        query += ` AND j.title ILIKE $${paramIndex}`;
        values.push(`%${title}%`);
        paramIndex++;
    }
    if(location){
        query += ` AND j.location ILIKE $${paramIndex}`;
        values.push(`%${location}%`);
        paramIndex++;
    }
    query += ` ORDER BY j.created_at DESC`;

    const jobs = await sql.query(query,values) as any[];
    res.json({jobs})

})

export const getJobById = TryCatch(async(req,res)=>{
    const {jobId} = req.params;

    const [job] = await sql`SELECT * FROM jobs WHERE job_id = ${jobId}`;
    if(!job){
        throw new ErrorHandler(404,"Job not found")
    }   
    res.json({job})
})


export const getAllApplicationsForJob = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const user = req.user;  
    if(!user){
        throw new ErrorHandler(401,"Unauthorized")
    }
    if(user.role !== "recruiter"){
        throw new ErrorHandler(403,"Forbidden: Only recruiters can view applications")
    }
    const {jobId} = req.params;

    const job = await sql`SELECT * FROM jobs WHERE job_id = ${jobId} AND posted_by_recruiter_id = ${user.user_id}`;
    if(job.length === 0){
        throw new ErrorHandler(404,"Job not found")
    }
    const applications = await sql`
    SELECT * FROM applications WHERE job_id = ${jobId} ORDER BY subscribed DESC,applied_at DESC`;
    res.json({applications})
})

export const updateApplicationStatus = TryCatch(async(req:AuthenticatedRequest,res)=>{
    const user = req.user;  
    if(!user){
        throw new ErrorHandler(401,"Unauthorized")
    }
    if(user.role !== "recruiter"){
        throw new ErrorHandler(403,"Forbidden: Only recruiters can update application status")
    }
    const {id} = req.params;
    const {status} = req.body;

    const [application] = await sql`SELECT * FROM applications WHERE application_id = ${id}`;
    if(!application){
        throw new ErrorHandler(404,"Application not found")
    }
    const [job] = await sql`SELECT * FROM jobs WHERE job_id = ${application.job_id} AND posted_by_recruiter_id = ${user.user_id}`;
    if(!job){
        throw new ErrorHandler(404,"Job not found")
    }
    if(!['Submitted','Rejected','Hired'].includes(status)){
        throw new ErrorHandler(400,"Invalid status value")
    }
    const updatedApplication = await sql`UPDATE applications SET status = ${status} WHERE application_id = ${id} RETURNING *;`

    
    

    const message = {
        to: application.applicant_email,
        subject: status === "Hired" ? "Congratulations! You got the job!" : `Update on your application for ${job.title}`,
        html: applicationStatusUpdateTemplate(job.title),
    }

    await publishToTopic("send-mail",message).catch((error)=>{
        console.log("Failed to publish message to kafka",error)
    })

    res.json({message:"Application status updated successfully",application:updatedApplication[0],job})
})